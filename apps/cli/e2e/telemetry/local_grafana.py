"""Run the local Grafana release gate: python3 local_grafana.py docker|podman /path/to/mcp-grafana."""

import argparse
import base64
import contextlib
import json
import os
from pathlib import Path
import secrets
import select
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

from receiver import REPO, port, run_server


def grafana(url, path, auth=None, data=None):
    headers = {"Accept": "application/json"}
    if auth:
        headers["Authorization"] = auth
    if data is not None:
        headers["Content-Type"] = "application/json"
    payload = None if data is None else json.dumps(data).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url + path, payload, headers), timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, None


class Checkout:
    def __init__(self, project, engine):
        self.project = project
        self.engine = engine
        self.password = secrets.token_hex(24)
        self.env = {**os.environ, "TELEMETRY_CONTAINER_RUNTIME": engine,
                    "GF_SECURITY_ADMIN_PASSWORD": self.password}
        self.env.pop("TELEMETRY_GRAFANA_PORT", None)
        self.env.pop("TELEMETRY_OTLP_PORT", None)

    def command(self, action, check=True, **overrides):
        return subprocess.run(["bash", "observability/lgtm/lifecycle.sh", action], cwd=self.project,
                              env={**self.env, **overrides}, capture_output=True, text=True, check=check, timeout=360)

    def up(self, grafana_port, otlp_port):
        self.url = f"http://127.0.0.1:{grafana_port}"
        self.endpoint = f"http://127.0.0.1:{otlp_port}"
        output = self.command("up", TELEMETRY_GRAFANA_PORT=str(grafana_port), TELEMETRY_OTLP_PORT=str(otlp_port)).stdout
        assert self.url in output and self.endpoint in output
        return output

    def viewer(self):
        basic = "Basic " + base64.b64encode(("admin:" + self.password).encode()).decode()
        path = "/api/serviceaccounts"
        status, account = grafana(self.url, path, basic, {"name": "release-reader", "role": "Viewer"})
        assert status in (200, 201)
        status, token = grafana(self.url, f"{path}/{account['id']}/tokens", basic,
                                {"name": "release-query", "secondsToLive": 600})
        assert status in (200, 201)
        bearer = "Bearer " + token["key"]
        assert grafana(self.url, "/api/datasources")[0] == 401
        assert grafana(self.url, "/api/dashboards/db", bearer, {"dashboard": {"title": "forbidden"}})[0] == 403
        return token["key"]

    def cleanup(self):
        # Names come from the lifecycle script in a test-owned temporary checkout.
        status = self.command("status", check=False).stdout.splitlines()
        container = next(line.split()[1] for line in status if line.startswith("Container:"))
        volume = next(line.split()[1] for line in status if line.startswith("Volume:"))
        for args in (["rm", "--force", container], ["volume", "rm", volume]):
            subprocess.run([self.engine, *args], capture_output=True, timeout=30)


@contextlib.contextmanager
def mcp(binary, checkout, token):
    example = checkout.project / "observability/mcp/grafana.example.json"
    entry = json.loads(example.read_text())["mcpServers"]["grafana-local"]
    assert entry["command"] == "mcp-grafana"
    env = {**os.environ, **entry["env"], "GRAFANA_URL": checkout.url, "GRAFANA_SERVICE_ACCOUNT_TOKEN": token}
    process = subprocess.Popen([binary, *entry["args"]], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL, text=True, env=env)
    sequence = 0

    def rpc(method, params, notify=False):
        nonlocal sequence
        sequence += 1
        message = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notify:
            message["id"] = sequence
        process.stdin.write(json.dumps(message) + "\n")
        process.stdin.flush()
        if notify:
            return
        while select.select([process.stdout], [], [], 30)[0]:
            reply = json.loads(process.stdout.readline())
            if reply.get("id") == sequence:
                assert "error" not in reply, method
                return reply["result"]
        raise TimeoutError(method)

    try:
        rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {},
                           "clientInfo": {"name": "stack-effect-release", "version": "1"}})
        rpc("notifications/initialized", {}, True)
        tools = [tool["name"] for tool in rpc("tools/list", {})["tools"]]
        assert not any(name.startswith(("update_", "create_", "delete_", "write_", "patch_")) for name in tools)

        def call(name, **arguments):
            result = rpc("tools/call", {"name": name, "arguments": arguments})
            assert not result.get("isError"), name
            return json.loads(result["content"][0]["text"])

        yield call
    finally:
        process.terminate()
        process.wait(timeout=10)


def until(probe):
    for _ in range(45):
        if result := probe():
            return result
        time.sleep(2)
    raise AssertionError("Telemetry failed to become queryable in the test window")


def investigate(checkout, token, service, binary):
    auth = "Bearer " + token
    status, dashboard = grafana(checkout.url, "/api/dashboards/uid/stack-effect-hello", auth)
    assert status == 200
    panels = {panel["id"]: panel for panel in dashboard["dashboard"]["panels"]}
    metric = panels[1]["targets"][0]["expr"].replace("$service", service)
    trace = panels[2]["targets"][0]["query"].replace("$service", service)
    log = panels[3]["targets"][0]["expr"].replace("$service", service)
    with mcp(binary, checkout, token) as call:
        samples = until(lambda: call("query_prometheus", datasourceUid="prometheus", expr=metric,
                                     queryType="instant").get("data"))
        assert any(row["metric"]["service_name"] == service and float(row["value"][1]) == 1 for row in samples)
        traces = until(lambda: call("search_tempo_traces", datasourceUid="tempo", query=trace,
                                    start="now-15m", end="now").get("traces"))
        match = traces[0]
        trace_id = match["traceID"].zfill(32)
        span_id = match["spanSets"][0]["spans"][0]["spanID"].zfill(16)
        detail = call("get_tempo_trace", datasourceUid="tempo", trace_id=trace_id)
        assert any(span["spanId"] == span_id and span["attributes"]["http.response.status_code"] == 429
                   for svc in detail["services"] for span in svc["spans"] if span["name"] == "GET /hello")
        query = log.replace("$trace_id", trace_id).replace("$span_id", span_id)
        since = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 900))
        print(f"{service}: counter=1, rejected trace={trace_id} span={span_id}", flush=True)
        logs = until(lambda: call("query_loki_logs", datasourceUid="loki", logql=query,
                                  startRfc3339=since).get("data"))
        assert any(row["line"] == "Hello request rate-limited" and row["structuredMetadata"]["trace_id"] == trace_id
                   and row["structuredMetadata"]["span_id"] == span_id for row in logs)
        return trace_id


def qualify(root, engine, binary):
    project = root / "orders"
    both = "workspace/root:workspace-telemetry-lgtm,workspace-grafana-mcp"
    subprocess.run(["bun", str(REPO / "apps/cli/e2e/entrypoint.ts"), "create", project.name, "--root", str(root),
                    "--runtime", "bun", "--target", "server/api:server-telemetry-otlp", "--target", both,
                    "--telemetry", "traces", "--telemetry", "metrics", "--telemetry", "logs", "--yes", "--no-git"],
                   cwd=REPO, check=True)
    second_project = root / "second" / project.name
    shutil.copytree(project / "observability", second_project / "observability")
    first, second = Checkout(project, engine), Checkout(second_project, engine)
    try:
        grafana_port, otlp_port = port(), port()
        first.up(grafana_port, otlp_port)
        token = first.viewer()
        dashboard = {"uid": "orders-overview", "title": "Orders overview", "schemaVersion": 39, "panels": []}
        (project / "observability/lgtm/dashboards/orders.json").write_text(json.dumps(dashboard))
        added = until(lambda: grafana(first.url, "/api/dashboards/uid/orders-overview", "Bearer " + token)[1])
        assert added["dashboard"]["title"] == dashboard["title"]
        run_server(project, "bun", first.endpoint, "checkout-one", "forward", headers="")
        trace_id = investigate(first, token, "checkout-one", binary)
        retained = "/api/datasources/proxy/uid/tempo/api/traces/" + trace_id
        first.command("down")
        assert first.url in first.command("up").stdout
        assert grafana(first.url, retained, "Bearer " + token)[0] == 200
        clash = second.command("up", check=False, TELEMETRY_GRAFANA_PORT=str(grafana_port),
                               TELEMETRY_OTLP_PORT=str(otlp_port))
        assert clash.returncode and "TELEMETRY_GRAFANA_PORT" in clash.stderr
        second.up(port(), port())
        other_token = second.viewer()
        run_server(project, "bun", second.endpoint, "checkout-two", "forward", headers="")
        investigate(second, other_token, "checkout-two", binary)
        assert grafana(second.url, retained, "Bearer " + other_token)[0] == 404
        first.command("down")
        assert second.url in second.command("status").stdout
    finally:
        for checkout in (second, first):
            checkout.cleanup()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", choices=("docker", "podman"))
    parser.add_argument("mcp_binary", type=Path)
    args = parser.parse_args()
    if args.engine == "podman":
        rootless = subprocess.check_output(["podman", "info", "--format", "{{.Host.Security.Rootless}}"], text=True)
        assert rootless.strip() == "true", "Run with rootless Podman"
    with tempfile.TemporaryDirectory(prefix="stack-lgtm-") as tmp:
        qualify(Path(tmp), args.engine, args.mcp_binary.resolve(strict=True))
    print(f"{args.engine}: dashboard queries, read-only MCP, persistence and checkout isolation passed")

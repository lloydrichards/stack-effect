"""Qualify generated servers against the real Collector shipped by the pinned CI dev environment."""

import argparse
import contextlib
import http.client
import itertools
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = Path(__file__).resolve().parents[4]
SIGNALS = ("traces", "metrics", "logs")
SECRETS = (
    "private-query-587",
    "private-header-587",
    "private-agent-587",
    "private-path-587",
    "private-body-587",
)
AUTH = "Bearer synthetic-token-587"
HEADERS = "Authorization=Bearer%20synthetic-token-587,x-team=private%2Fteam"


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(port_number, path, headers=None, method="GET", body=None):
    connection = http.client.HTTPConnection("127.0.0.1", port_number, timeout=2)
    try:
        connection.request(method, path, headers=headers or {}, body=body)
        response = connection.getresponse()
        response.read()
        return response.status
    finally:
        connection.close()


@contextlib.contextmanager
def launch(command, cwd, env, output):
    with output.open("wb") as log:
        process = subprocess.Popen(command, cwd=cwd, env=env, stdout=log, stderr=log)
        try:
            yield process
        finally:
            if process.poll() is None:
                process.kill()
            process.wait()


def ready(process, number, path, diagnostics):
    for _ in range(200):
        if process.poll() is not None:
            raise AssertionError(
                f"Exited before readiness: {diagnostics.read_text()[-2000:]}"
            )
        try:
            if request(number, path) == 200:
                return
        except OSError:
            pass
        time.sleep(0.05)
    raise AssertionError("Timed out waiting for readiness")


@contextlib.contextmanager
def collector(binary, directory):
    listen, health = port(), port()
    address = f"127.0.0.1:{listen}"
    config = {
        "extensions": {"health_check": {"endpoint": f"127.0.0.1:{health}"}},
        "receivers": {"otlp": {"protocols": {"http": {"endpoint": address}}}},
        "exporters": {
            f"file/{s}": {"path": str(directory / s), "flush_interval": "50ms"}
            for s in SIGNALS
        },
        "service": {
            "telemetry": {"metrics": {"level": "none"}},
            "extensions": ["health_check"],
            "pipelines": {
                s: {"receivers": ["otlp"], "exporters": [f"file/{s}"]} for s in SIGNALS
            },
        },
    }
    filename = directory / "collector.yaml"
    filename.write_text(json.dumps(config))
    log = directory / "collector.log"
    with launch(
        [binary, "--config", str(filename)], directory, os.environ, log
    ) as process:
        ready(process, health, "/", log)
        yield listen


@contextlib.contextmanager
def gateway(upstream, mode):
    calls = []
    release = threading.Event()

    class Proxy(BaseHTTPRequestHandler):
        def do_POST(self):
            data = self.rfile.read(int(self.headers["content-length"]))
            calls.append((self.path, self.headers))
            if mode == "stall":
                release.wait(30)
                return
            status, body = 401, b""
            if mode == "forward" and self.path.startswith("/team-a/"):
                with contextlib.closing(
                    http.client.HTTPConnection("127.0.0.1", upstream, timeout=3)
                ) as conn:
                    conn.request(
                        "POST",
                        self.path.removeprefix("/team-a"),
                        data,
                        {"Content-Type": self.headers["content-type"]},
                    )
                    response = conn.getresponse()
                    status, body = response.status, response.read()
            if mode == "forward" and status != 200:
                print("Collector rejected payload", status, body[:200], flush=True)
            self.send_response(status)
            self.send_header("Content-Type", "application/x-protobuf")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Proxy) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/team-a", calls
        finally:
            release.set()
            server.shutdown()
            thread.join()


def records(directory, label, resource_key, scope_key, item_key, service):
    filename = directory / label
    batches = filename.read_text().splitlines() if filename.exists() else []
    for line in batches:
        for resource in json.loads(line)[resource_key]:
            attrs = {
                a["key"]: a["value"].get("stringValue")
                for a in resource["resource"]["attributes"]
            }
            if attrs.get("service.name") == service:
                for scope in resource[scope_key]:
                    for item in scope[item_key]:
                        yield attrs.get("service.instance.id"), item


def assert_walkthrough(
    directory, selected, service, rejections=1, replicas=1, expected_instance=None
):
    # The file exporter flushes asynchronously, including after the servers exit.
    deadline = time.monotonic() + 5
    while True:
        try:
            by_instance = {}
            for signal_name, resource, scope, item in (
                ("traces", "resourceSpans", "scopeSpans", "spans"),
                ("metrics", "resourceMetrics", "scopeMetrics", "metrics"),
                ("logs", "resourceLogs", "scopeLogs", "logRecords"),
            ):
                for instance, record in records(
                    directory, signal_name, resource, scope, item, service
                ):
                    assert instance, (
                        service,
                        signal_name,
                        "missing service.instance.id",
                    )
                    if instance not in by_instance:
                        by_instance[instance] = {name: [] for name in SIGNALS}
                    by_instance[instance][signal_name].append(record)
            assert len(by_instance) == (replicas if selected else 0), (
                service,
                list(by_instance),
            )
            if expected_instance is not None:
                assert set(by_instance) == {expected_instance}, list(by_instance)
            for signals in by_instance.values():
                assert_instance_walkthrough(selected, service, rejections, signals)
            return
        except (AssertionError, json.JSONDecodeError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.05)


def assert_instance_walkthrough(selected, service, rejections, signals):
    spans, metrics, logs = (signals[name] for name in SIGNALS)
    for name, items in signals.items():
        assert bool(items) == (name in selected), (service, name, len(items))
    captured = json.dumps([spans, logs])
    for value in SECRETS:
        assert value not in captured, f"HTTP telemetry contains {value}"
    if "metrics" in selected:
        assert any(
            float(p.get("asDouble", p.get("asInt", 0))) == rejections
            for metric in metrics
            if metric["name"] == "hello.rate_limit.rejections"
            for p in metric["sum"]["dataPoints"]
        )
    if "traces" in selected:
        limited = [
            s
            for s in spans
            if s["name"] == "GET /hello"
            and any(
                a["key"] == "http.response.status_code"
                and str(a["value"].get("intValue")) == "429"
                for a in s.get("attributes", [])
            )
        ]
        assert len(limited) == rejections
        assert any(s["name"] == "POST" for s in spans), (
            "Unmatched request should use the method alone"
        )
    if "logs" in selected:
        messages = [
            r for r in logs if "Hello request rate-limited" in str(r.get("body"))
        ]
        assert len(messages) == rejections
        for record in messages:
            annotations = {a["key"]: a["value"] for a in record["attributes"]}
            assert annotations["http.method"]["stringValue"] == "GET"
            assert annotations["operation"]["stringValue"] == "quota-check"
        access_attributes = {
            "http.method": {"stringValue": "GET"},
            "http.status": {"intValue": "429"},
        }
        assert any(
            {a["key"]: a["value"] for a in r["attributes"]} == access_attributes
            for r in logs
            if r.get("body", {}).get("stringValue") == "Sent HTTP response"
        ), "Expected a sanitized 429 access log"
        if "traces" in selected:
            operation_ids = {(s["traceId"], s["spanId"]) for s in limited}
            assert len(operation_ids) == rejections
            assert {(r["traceId"], r["spanId"]) for r in messages} == operation_ids


def run_server(
    project,
    runtime,
    endpoint,
    service,
    mode,
    headers=HEADERS,
    *,
    replicas_ready=None,
    resource_attributes=None,
):
    number = port()
    log = project / f"process-{number}.log"
    env = {
        **os.environ,
        "PORT": str(number),
        "HOST": "127.0.0.1",
        "HELLO_RATE_LIMIT": "1",
        "OTEL_EXPORTER_OTLP_HEADERS": headers,
    }
    for key in (
        "OTEL_EXPORTER_OTLP_ENDPOINT",
        "OTEL_SERVICE_NAME",
        "OTEL_RESOURCE_ATTRIBUTES",
    ):
        env.pop(key, None)
    if resource_attributes is not None:
        env["OTEL_RESOURCE_ATTRIBUTES"] = resource_attributes
    if endpoint is not None:
        env["OTEL_EXPORTER_OTLP_ENDPOINT"] = endpoint
    if service:
        env["OTEL_SERVICE_NAME"] = service
    command = (
        ["bun", "src/index.ts"]
        if runtime == "bun"
        else ["node", "--import", "tsx", "src/index.ts"]
    )
    with launch(command, project / "apps/api", env, log) as process:
        if mode.startswith("invalid"):
            assert process.wait(timeout=15) != 0
        else:
            ready(process, number, "/", log)
            if replicas_ready:
                replicas_ready.wait(timeout=20)
            if mode == "store failure":
                assert request(number, "/hello") == 503
            else:

                def hello():
                    return request(
                        number,
                        f"/hello?q={SECRETS[0]}",
                        {"X-Private": SECRETS[1], "User-Agent": SECRETS[2]},
                    )

                assert hello() == 200
                if mode == "overlap":
                    with ThreadPoolExecutor(2) as pool:
                        pending = [pool.submit(hello) for _ in range(2)]
                        assert [f.result() for f in pending] == [429, 429]
                else:
                    assert hello() == 429
                assert (
                    request(number, f"/{SECRETS[3]}", method="POST", body=SECRETS[4])
                    == 404
                )
            stopping = time.monotonic()
            process.send_signal(signal.SIGTERM)
            process.wait(timeout=20)
            if mode == "stall single exporter":
                elapsed = time.monotonic() - stopping
                # The runtime also finalizes the HTTP server. Allow CI scheduling
                # overhead while distinguishing a three-second flush from immediate loss.
                assert 2.4 <= elapsed < 7, (
                    f"Single-exporter shutdown took {elapsed:.2f}s"
                )
    diagnostics = log.read_text()
    for value in (
        AUTH,
        "synthetic-token-587",
        HEADERS,
        "private%2Fteam",
        "private/team",
        "invalid-secret-587",
    ):
        assert value not in diagnostics, (
            "Exporter diagnostic disclosed a synthetic credential"
        )
    if mode.startswith("invalid"):
        assert mode.split(":")[1] in diagnostics
    else:
        assert "CORS allowed origins" in diagnostics, "Operational console log missing"
        if mode == "store failure":
            assert "Hello rate limiter failed" in diagnostics


def exercise(root, binary, runtime, selected):
    project = root / "example"
    flags = list(itertools.chain.from_iterable(("--telemetry", s) for s in selected))
    subprocess.run(
        [
            "bun",
            str(REPO / "apps/cli/e2e/entrypoint.ts"),
            "create",
            project.name,
            "--root",
            str(root),
            "--runtime",
            runtime,
            "--target",
            "server/api:server-telemetry-otlp",
            "--yes",
            "--no-git",
            *flags,
        ],
        cwd=REPO,
        check=True,
    )
    if "logs" in selected:
        # A feature can add request context to its own event.
        limiter = project / "apps/api/src/api/HelloRateLimit.ts"
        source = limiter.read_text()
        event = 'Effect.logInfo("Hello request rate-limited")'
        assert source.count(event) == 1
        annotations = 'Effect.annotateLogs({ "http.method": "GET", operation: "quota-check" })'
        limiter.write_text(source.replace(event, f"{event}.pipe({annotations})"))
    with collector(binary, root) as upstream:
        with gateway(upstream, "forward") as (endpoint, calls):
            # Exercise the default package identity and an operator override on both runtimes.
            service = None if len(selected) == 3 else "test-override"
            replicas = 2 if len(selected) == 3 else 1
            with ThreadPoolExecutor(replicas) as pool:
                started = threading.Barrier(replicas)
                servers = [
                    pool.submit(
                        run_server,
                        project,
                        runtime,
                        endpoint,
                        service,
                        "forward",
                        replicas_ready=started,
                    )
                    for _ in range(replicas)
                ]
                for server in servers:
                    server.result()
            assert {p for p, _ in calls} == {f"/team-a/v1/{s}" for s in selected}
            for _, h in calls:
                assert h["content-type"] == "application/x-protobuf"
                assert h["authorization"] == AUTH and h["x-team"] == "private/team"
            assert_walkthrough(
                root, selected, service or "server-api", replicas=replicas
            )
        if len(selected) == 1:
            with gateway(upstream, "stall") as (endpoint, calls):
                run_server(project, runtime, endpoint, None, "stall single exporter")
                assert {p for p, _ in calls} == {f"/team-a/v1/{selected[0]}"}
        if not selected:
            run_server(
                project,
                runtime,
                "invalid-secret-587",
                None,
                "inactive",
                "invalid-secret-587",
            )
        if len(selected) == 3:
            with gateway(upstream, "forward") as (endpoint, _):
                run_server(
                    project,
                    runtime,
                    endpoint,
                    "overlap",
                    "overlap",
                    resource_attributes="service.instance.id=operator%2Freplica",
                )
                assert_walkthrough(
                    root,
                    selected,
                    "overlap",
                    rejections=2,
                    expected_instance="operator/replica",
                )
            for mode in ("deny", "stall"):
                with gateway(upstream, mode) as (endpoint, calls):
                    run_server(project, runtime, endpoint, None, mode)
                    assert {p for p, _ in calls} == {
                        f"/team-a/v1/{s}" for s in selected
                    }
            run_server(project, runtime, None, None, "no endpoint")
            run_server(project, runtime, f"http://127.0.0.1:{port()}", None, "outage")
            run_server(
                project,
                runtime,
                "invalid-secret-587",
                None,
                "invalid:OTEL_EXPORTER_OTLP_ENDPOINT",
            )
            run_server(
                project,
                runtime,
                "http://localhost",
                None,
                "invalid:OTEL_EXPORTER_OTLP_HEADERS",
                "invalid-secret-587",
            )

        # Substitute the storage service in the disposable server to exercise the real
        # middleware error branch independently of an ordinary quota rejection.
        if not selected or len(selected) == 3:
            limiter = project / "apps/api/src/api/HelloRateLimit.ts"
            original = limiter.read_text()
            assert original.count("RateLimiter.layerStoreMemory") == 1
            failure = """Layer.succeed(RateLimiter.RateLimiterStore, {
                fixedWindow: fail, tokenBucket: fail, adaptiveConsume: fail, adaptiveFeedback: fail
            })"""
            fail = """const fail = () => Effect.fail(new RateLimiter.RateLimiterError({
                reason: new RateLimiter.RateLimitStoreError({ message: "Fixture store unavailable" })
            }));"""
            limiter.write_text(
                original.replace(
                    "export const HelloRateLimit",
                    fail + "\nexport const HelloRateLimit",
                ).replace("RateLimiter.layerStoreMemory", failure)
            )
            run_server(project, runtime, None, None, "store failure")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("collector")
    parser.add_argument("runtime", choices=("bun", "node"))
    args = parser.parse_args()
    for count in (3, 0, 1, 2):
        for selection in itertools.combinations(SIGNALS, count):
            print(args.runtime, selection or "all off", flush=True)
            with tempfile.TemporaryDirectory(prefix="stack-otel-") as tmp:
                exercise(Path(tmp), args.collector, args.runtime, selection)

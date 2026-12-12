/** Run with Bun. Exercise the generated entry point and both tracing transports. */
// oxlint-disable-next-line no-restricted-imports -- This executable runs outside Vitest.
import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema } from "effect";
import { DevToolsSchema } from "effect/devtools";
import { labsCatalogArgs } from "../fixtures/labs-source";

const decodeRequest = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.toCodecJson(DevToolsSchema.Request)),
);

const traceId = "a1300000000000000000000000000587";
const entrypoint = join(import.meta.dir, "../entrypoint.ts");
const devtools = "server-devtools";
const exporter = "server-telemetry-otlp";

const scaffold = (args: Array<string>) => {
  const result = Bun.spawnSync(["bun", entrypoint, ...args, "--yes"], {
    stdout: "pipe",
    stderr: "pipe",
  });

  assert.equal(
    result.exitCode,
    0,
    result.stdout.toString() + result.stderr.toString(),
  );
};

const track = async (
  project: string,
  enableDevtools: boolean,
  enableExporter: boolean,
  hop?: "owned" | "external" | "opt-in",
) => {
  const finished: Array<DevToolsSchema.Span> = [];
  const traces: Array<Buffer> = [];
  const snapshots: Array<string> = [];
  const upstreamHeaders: Array<Headers> = [];

  const receiver = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, server) {
      if (server.upgrade(request)) return;

      if (new URL(request.url).pathname === "/graphql") {
        upstreamHeaders.push(request.headers);

        return Response.json({
          data: { item: { id: "demo", name: "Demo item" } },
        });
      }

      assert.equal(new URL(request.url).pathname, "/v1/traces");
      assert.equal(
        request.headers.get("content-type"),
        "application/x-protobuf",
      );
      traces.push(Buffer.from(await request.arrayBuffer()));

      return new Response(null);
    },
    websocket: {
      message(ws, message) {
        for (const line of message.toString().trim().split("\n")) {
          snapshots.push(line);
          const record = decodeRequest(line);

          if (record._tag === "Ping") ws.send('{"_tag":"Pong"}\n');

          if (record._tag === "Span" && record.status._tag === "Ended")
            finished.push(record);
        }
      },
    },
  });

  const reservation = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: { data() {} },
  });

  const port = reservation.port;
  reservation.stop();

  const child = Bun.spawn(["bun", "src/index.ts"], {
    cwd: join(project, "apps/api"),
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DEVTOOLS: String(enableDevtools),
      UPSTREAM_GRAPHQL_URL:
        hop === "external" || hop === "opt-in"
          ? new URL("/graphql", receiver.url).href
          : undefined,
      DEVTOOLS_URL: `ws://127.0.0.1:${receiver.port}`,
      OTEL_EXPORTER_OTLP_ENDPOINT: enableExporter
        ? receiver.url.href
        : undefined,
    },
  });

  const output = Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;

    for (let i = 0; i < 150 && child.exitCode === null; i++) {
      ready = await fetch(base).then(
        (r) => r.ok,
        () => false,
      );

      if (ready) break;
      await Bun.sleep(50);
    }

    assert.ok(
      ready,
      child.exitCode === null
        ? "Server did not become ready"
        : (await output).join("\n"),
    );

    const res = await fetch(base + "/hello?email=private-devtools-query", {
      headers: {
        "user-agent": "private-devtools-agent",
        "x-token": "private-devtools-header",
        traceparent: `00-${traceId}-2600000000000587-01`,
      },
    });

    assert.equal(res.status, 200);
    await res.text();
    await fetch(
      base + "/private-devtools-unmatched?key=private-devtools-param",
    );

    if (hop === "owned") {
      const response = await fetch(base + "/private-devtools-query-method", {
        method: "QUERY",
      });

      assert.equal(response.status, 404);
      await response.text();
    }

    if (hop) {
      const item = await fetch(base + "/upstream-items/demo", {
        headers: { traceparent: `00-${traceId}-2600000000000587-01` },
      });

      assert.equal(item.status, 200, await item.text());
    }

    child.kill("SIGTERM");

    const stopped = await Promise.race([
      child.exited.then(() => true),
      Bun.sleep(12000).then(() => false),
    ]);

    assert.ok(stopped, "DevTools or OTLP blocked shutdown");

    const span = finished.find(
      (s) =>
        s.traceId === traceId && s.attributes.get("http.route") === "/hello",
    );

    assert.equal(
      span !== undefined,
      enableDevtools,
      "DevTools must see the finished /hello span when enabled",
    );
    assert.equal(
      traces.some((body) => body.includes(Buffer.from(traceId, "hex"))),
      enableExporter,
    );
    assert.ok(
      !snapshots.some((line) => line.includes("private-devtools")),
      "DevTools transmitted private HTTP data",
    );

    if (span) assert.equal(span.name, "GET /hello");

    if (hop === "owned") {
      assert.ok(finished.some((s) => s.name === "QUERY"));
    }

    if (hop) {
      assert.ok(
        finished.some((s) => s.traceId === traceId && s.name === "POST"),
        `Local outgoing span missing: ${finished.map((s) => [s.name, s.traceId, s.attributes.get("http.route")].join(" ")).join(", ")}`,
      );

      if (hop === "owned") {
        assert.ok(
          finished.some(
            (s) => s.traceId === traceId && s.name === "POST /graphql",
          ),
          "Owned server did not join the trace",
        );
      } else {
        assert.equal(upstreamHeaders.length, 1);
        const headers = upstreamHeaders[0];
        assert.ok(headers);

        if (hop === "external") {
          assert.equal(headers.get("traceparent"), null);
          assert.equal(headers.get("b3"), null);
        } else {
          assert.ok(headers.get("traceparent")?.includes(traceId));
        }
      }
    }

    if (span && enableExporter) {
      // OTLP Span fields 1 and 2 encode the trace ID (16 bytes) and the span ID (8 bytes).
      const identity = Buffer.from(
        `0a10${span.traceId}1208${span.spanId}`,
        "hex",
      );

      assert.ok(
        traces.some((body) => body.includes(identity)),
        "OTLP and DevTools received different spans",
      );
    }
  } finally {
    child.kill("SIGKILL");
    await child.exited;
    await receiver.stop(true);
  }
};

const root = await mkdtemp(join(tmpdir(), "stack-tracers-"));

try {
  for (const [name, first, second] of [
    ["together", `${devtools},${exporter},server-graphql-client`],
    ["devtools-first", devtools, exporter],
    ["exporter-first", exporter, devtools],
  ] as const) {
    const project = join(root, name);
    scaffold([
      "create",
      name,
      "--root",
      root,
      "--no-git",
      ...labsCatalogArgs,
      "--telemetry",
      "traces",
      "--target",
      `server/api:${first}`,
    ]);

    if (second) {
      await track(project, first === devtools, first === exporter);

      if (first === devtools) {
        await copyFile(
          join(
            import.meta.dir,
            "../../../../catalogs/official/templates/server-devtools/src/observability/DevTools.previous.ts",
          ),
          join(project, "apps/api/src/observability/DevTools.ts"),
        );
      }

      scaffold([
        "add",
        "--root",
        project,
        "--trust",
        "--target",
        `server/api:${second}`,
      ]);
    }

    await track(project, true, true, name === "together" ? "owned" : undefined);

    if (name === "together") {
      await track(project, true, false);
      await track(project, false, true);
      await track(project, true, true, "external");
      const adapter = join(project, "apps/api/src/api/UpstreamItems.ts");
      const source = await readFile(adapter, "utf8");
      await writeFile(adapter, source.replace("Option.isNone(url)", "true"));
      await track(project, true, true, "opt-in");
    }

    process.stdout.write(`${name}: matched finished DevTools and OTLP spans\n`);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}

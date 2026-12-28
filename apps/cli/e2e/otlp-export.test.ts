import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { join } from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Predicate } from "effect";
import { CLI } from "./harness";

const guidePath = new URL(
  "../../docs/app/content/local-telemetry.mdx",
  import.meta.url,
).pathname;

const authToken = "synthetic-otlp-token";
const customToken = "synthetic-otlp-custom-token";
const startupTimeout = { timeout: 10_000 };

type Runtime = "bun" | "node";

type ExportAttempt = {
  readonly response: ServerResponse;
  readonly body: Buffer;
  readonly startedAt: number;
  readonly authenticated: boolean;
};

type RunningServer = {
  readonly attempts: ReadonlyArray<ExportAttempt>;
  readonly hello: () => Promise<void>;
  readonly diagnostics: () => string;
  readonly stop: () => Promise<number>;
};

const withCollector = async (
  directory: string,
  runtime: Runtime,
  mode: "stall-first-body" | "stall-all",
  check: (server: RunningServer) => Promise<void>,
) => {
  const attempts: Array<ExportAttempt> = [];

  await using collector = createServer((request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/logs") {
      response.writeHead(404).end();

      return;
    }

    const chunks: Array<Buffer> = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.once("end", () => {
      attempts.push({
        response,
        body: Buffer.concat(chunks),
        startedAt: performance.now(),
        authenticated:
          request.headers.authorization === `Bearer ${authToken}` &&
          request.headers["x-otlp-key"] === customToken,
      });

      if (mode === "stall-all") return;

      if (attempts.length === 1) {
        response.writeHead(200, { "Content-Length": "1" });
        response.flushHeaders();

        return;
      }

      response
        .writeHead(200, { "Content-Type": "application/x-protobuf" })
        .end();
    });
  });

  await once(collector.listen(0, "127.0.0.1"), "listening");
  const address = collector.address();

  if (address === null || Predicate.isString(address)) {
    throw new Error("Expected the collector to listen on a TCP port");
  }

  const args =
    runtime === "node" ? ["--import", "tsx", "src/index.ts"] : ["src/index.ts"];

  const child = spawn(runtime, args, {
    cwd: directory,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith("OTEL_")),
      ),
      PORT: "0",
      HOST: "127.0.0.1",
      HELLO_RATE_LIMIT: "100",
      OTEL_SERVICE_NAME: "otlp-deadline-test",
      OTEL_LOGS_EXPORTER: "otlp",
      OTEL_METRICS_EXPORTER: "none",
      OTEL_TRACES_EXPORTER: "none",
      OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${address.port}`,
      OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer%20${authToken},x-otlp-key=${customToken}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  let exitedAt: number | undefined;

  const { promise: closed, resolve: markClosed } =
    Promise.withResolvers<void>();

  child.once("close", () => {
    exitedAt = performance.now();
    markClosed();
  });
  child.once("error", (error) => {
    output += error.message;
  });

  const collect = (chunk: string) => {
    output += chunk;
  };

  child.stdout.setEncoding("utf8").on("data", collect);
  child.stderr.setEncoding("utf8").on("data", collect);

  try {
    const listenPort = () =>
      /Listening on http:\/\/\S+:(\d+)/.exec(output)?.[1];

    await expect.poll(listenPort, startupTimeout).toBeDefined();
    const port = listenPort();
    assert.isDefined(port);

    await check({
      attempts,
      diagnostics: () => output,
      hello: async () => {
        const response = await fetch(`http://127.0.0.1:${port}/hello`, {
          signal: AbortSignal.timeout(2_000),
        });

        await response.arrayBuffer();
        assert.equal(response.status, 200);
      },
      stop: async () => {
        const startedAt = performance.now();

        assert.isTrue(child.kill("SIGTERM"));
        await expect.poll(() => exitedAt, { timeout: 6_000 }).toBeDefined();
        assert.isDefined(exitedAt);
        assert.equal(child.exitCode, 130, "Effect handled the interrupt");

        return exitedAt - startedAt;
      },
    });
  } finally {
    if (exitedAt === undefined) child.kill("SIGKILL");
    collector.closeAllConnections();
    await closed;
  }
};

const firstExport = async ({ hello, attempts }: RunningServer) => {
  await hello();
  await expect.poll(() => attempts.length, startupTimeout).toBeGreaterThan(0);
  const first = attempts[0];
  assert.isDefined(first);

  return first;
};

const expectRecovery = async (server: RunningServer) => {
  const first = await firstExport(server);
  await server.hello();
  await expect
    .poll(() => first.response.destroyed, { timeout: 14_000 })
    .toBe(true);
  assert.isFalse(first.response.writableEnded);
  assert.isAtLeast(performance.now() - first.startedAt, 8_000);

  // A retry sends the original bytes. A distinct body confirms the next batch drained.
  await expect
    .poll(
      () =>
        server.attempts.some(
          (attempt) =>
            attempt.response.writableFinished &&
            !attempt.body.equals(first.body),
        ),
      { timeout: 8_000 },
    )
    .toBe(true);
  await server.hello();
};

const expectBoundedShutdown = async (server: RunningServer) => {
  const first = await firstExport(server);
  const elapsed = await server.stop();
  assert.isAtLeast(elapsed, 2_400, "Allow a best-effort shutdown flush");
  assert.isBelow(elapsed, 5_500, "Exit near the three-second shutdown bound");
  await expect.poll(() => first.response.destroyed).toBe(true);
};

const expectRedactedTimeout = async (server: RunningServer) => {
  const first = await firstExport(server);
  await expect
    .poll(server.diagnostics, { timeout: 55_000 })
    .toContain("timed out after");
  assert.isTrue(
    first.authenticated,
    "The collector received the test credentials",
  );
  assert.notInclude(server.diagnostics(), authToken);
  assert.notInclude(server.diagnostics(), customToken);
  await server.hello();
};

const checks = [
  ["stall-first-body", expectRecovery],
  ["stall-all", expectBoundedShutdown],
  ["stall-all", expectRedactedTimeout],
] as const;

layer(CLI.layer)("documented OTLP exporter", (it) => {
  for (const runtime of ["bun", "node"] as const) {
    it.effect(`bounds stalled OTLP requests on ${runtime}`, () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;
        const name = `otlp-export-${runtime}`;

        const packageManager =
          runtime === "node" ? ["--package-manager", "npm"] : [];

        const result = yield* cli.run(
          "create",
          name,
          "--root",
          cli.workdir,
          "--runtime",
          runtime,
          ...packageManager,
          "--target",
          "server/api:server-http-api",
          "--yes",
          "--no-git",
        );

        assert.equal(result.exitCode, 0, result.stdout + result.stderr);

        const guide = yield* fs.readFileString(guidePath);
        const section = guide.split(/^#+ Connect a generated server$/m)[1];

        const snippet = section
          ?.split(/^#+ /m)[0]
          ?.match(/```ts\n([\s\S]*?)\n```/)?.[1];

        assert.isDefined(
          snippet,
          "Expected a TypeScript exporter in the local telemetry guide under 'Connect a generated server'",
        );

        yield* cli.withinProject(name, function* (project) {
          const entry = "apps/api/src/index.ts";

          const source = yield* fs
            .readFileString(join(project.dir, entry))
            .pipe(Effect.orDie);

          assert.include(source, ".pipe(Layer.unwrap, Layer.launch)");

          const wired = source.replace(
            ".pipe(Layer.unwrap, Layer.launch)",
            ".pipe(Layer.unwrap, Layer.provide(Telemetry), Layer.launch)",
          );

          yield* project.writeFile(entry, `${snippet}\n\n${wired}`);

          const directory = join(project.dir, "apps/api");

          for (const [mode, check] of checks) {
            yield* Effect.promise(() =>
              withCollector(directory, runtime, mode, check),
            );
          }
        });
      }).pipe(Effect.provide(NodeServices.layer)),
    );
  }
});

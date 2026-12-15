{{stack:#if runtime=bun}}import { BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import {
  NodeHttpServer,
  NodeRuntime,
  NodeServices,
} from "@effect/platform-node";
// @effect-diagnostics-next-line nodeBuiltinImport:off
import { createServer } from "node:http";{{stack:/if}}
import { buildEntry } from "@stack-effect/author";
import { Array, Console } from "effect";

export const build = buildEntry(
  new URL("../catalog/index.ts", import.meta.url),
);

/** File system, path, and child process services for the catalog scripts. */
export const Services = {{stack:#if runtime=bun}}BunServices{{stack:/if}}{{stack:#if runtime=node}}NodeServices{{stack:/if}}.layer;

const causes = (error: Error): Array<string> =>
  error.cause instanceof Error
    ? [error.cause.message, ...causes(error.cause)]
    : [];

/** Print an error with each cause under it, such as the HTTP status behind a failed fetch. */
export const reportError = (error: Error) =>
  Console.error(
    Array.join(
      [
        error.message,
        ...Array.map(causes(error), (message) => `  Caused by: ${message}`),
      ],
      "\n",
    ),
  );

export const runMain = {{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}.runMain;

/** An HTTP server on a free loopback port, where the CLI accepts `http:`. */
export const LoopbackServer = {{stack:#if runtime=bun}}BunHttpServer.layer({
  hostname: "127.0.0.1",
  port: 0,
}){{stack:/if}}{{stack:#if runtime=node}}NodeHttpServer.layer(createServer, {
  host: "127.0.0.1",
  port: 0,
}){{stack:/if}};

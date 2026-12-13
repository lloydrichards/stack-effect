{{stack:#if runtime=bun}}import { BunRuntime } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeRuntime } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoRuntime } from "@effect/platform-deno";{{stack:/if}}
import { Console, Effect } from "effect";
import { checkDatabaseHealth } from "../src/HealthCheck";
import { DatabaseLayer } from "../src/Migrations";

const main = Effect.gen(function* () {
  const healthy = yield* checkDatabaseHealth;
  yield* Console.log(healthy ? "Database is healthy" : "Database is unhealthy");
}).pipe(
{{stack:#if effectOxlint}}  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- This script is the application entry point.
{{stack:/if}}  Effect.provide(DatabaseLayer),
);

{{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain(main);

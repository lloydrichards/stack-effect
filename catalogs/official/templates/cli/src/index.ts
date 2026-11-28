{{stack:#if runtime=bun}}import { BunRuntime, BunServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoRuntime, DenoServices } from "@effect/platform-deno";{{stack:/if}}{{stack:#if runtime=node}}import { NodeRuntime, NodeServices } from "@effect/platform-node";{{stack:/if}}
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";

const root = Command.make("{{stack:packageName}}");

// NOTE: Modules inject additional subcommands through Command.withSubcommands.
const AllCommands = Command.withSubcommands([]);

// NOTE: Modules append additional runtime layers through Layer.mergeAll.
const RuntimeLayers = Layer.mergeAll({{stack:#if runtime=bun}}BunServices{{stack:/if}}{{stack:#if runtime=node}}NodeServices{{stack:/if}}{{stack:#if runtime=deno}}DenoServices{{stack:/if}}.layer);

root.pipe(
  AllCommands,
  Command.run({ version: "0.0.0" }),
  Effect.provide(RuntimeLayers),
  {{stack:#if runtime=bun}}BunRuntime{{stack:/if}}{{stack:#if runtime=node}}NodeRuntime{{stack:/if}}{{stack:#if runtime=deno}}DenoRuntime{{stack:/if}}.runMain,
);

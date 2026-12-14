import { NodeServices } from "@effect/platform-node";
import * as Catalog from "@stack-effect/author";
import { Console, Effect, Schema } from "effect";

// Run the public loader outside Vitest so that both hosts resolve the entry's imports.
const report = Effect.gen(function* () {
  const { provenance } = yield* Catalog.buildEntry(
    new URL("./src/registry.ts", import.meta.url),
  );

  const json = yield* Schema.encodeEffect(
    Schema.fromJsonString(Schema.Array(Catalog.DefinitionProvenance)),
  )(provenance);

  yield* Console.log(json);
});

await Effect.runPromise(report.pipe(Effect.provide(NodeServices.layer)));

import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

// Add more features here in the order you want to publish them.
const features = Array.of();

export default Catalog.define(
  "{{stack:projectName}}",
  { order: "declaration" },
  Effect.all(features, { discard: true }),
).pipe(
{{stack:#if effectOxlint}}  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- This is the catalog entry point.
{{stack:/if}}  Effect.provide(Catalog.BuildRoot.layer("..")),
);

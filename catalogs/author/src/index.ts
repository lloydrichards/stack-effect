import { buildOfficialCatalog } from "@repo/catalog-official/service";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { Starter, StarterEffectApis } from "./modules";
import { Registry } from "./targets";

/** The catalog ID of the published `author.json` document. */
const AUTHOR_CATALOG_ID = "stack-effect-author";

/** The author catalog, which creates a standalone catalog registry project. */
export default Catalog.define(
  AUTHOR_CATALOG_ID,
  {
    official: buildOfficialCatalog.pipe(Effect.map(({ document }) => document)),
    order: "declaration",
  },
  Effect.gen(function* () {
    yield* Registry;
    yield* StarterEffectApis;
    yield* Starter;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer("..")));

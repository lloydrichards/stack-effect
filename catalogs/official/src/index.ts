import { OFFICIAL_CATALOG_ID } from "@repo/domain/Catalog";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { modules } from "./moduleRegistry";
import * as Targets from "./targetRegistry";

/** The official Stack Effect catalog, in published declaration order. */
export default Catalog.define(
  OFFICIAL_CATALOG_ID,
  { finalizeScripts: "allow", order: "declaration" },
  Effect.gen(function* () {
    yield* Targets.Workspace;
    yield* Targets.CloudflareWorker;
    yield* Targets.React;
    yield* Targets.Docs;
    yield* Targets.Foldkit;
    yield* Targets.Server;
    yield* Targets.McpServer;
    yield* Targets.Cli;
    yield* Targets.Package;
    yield* Targets.AiPackage;
    yield* Targets.DatabasePackage;

    yield* modules;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer("..")));

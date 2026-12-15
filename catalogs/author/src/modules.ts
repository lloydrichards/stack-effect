import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Registry } from "./targets";

const Workspace = Catalog.external("official").target("workspace");

const previewEffectApis = workspaceEffectApis(
  "catalog-starter",
  "Catalog Starter Effect APIs",
  [
    "effect/http/HttpServerResponse",
    "effect/process/ChildProcess",
    "effect/process/ChildProcessSpawner",
  ],
  Workspace,
);

export const StarterEffectApis = Catalog.module(
  previewEffectApis.id,
  previewEffectApis.options,
);

const catalogEntry = (
  targetVariable: string,
  argument: string,
): Catalog.ContributionInput => ({
  _tag: "ts-call-arg",
  path: Catalog.targetPath("catalog/index.ts"),
  targetVariable,
  functionName: "Array.of",
  argument,
  import: { moduleSpecifier: "./starter.ts", namedImports: [argument] },
});

export const Starter = Catalog.module("catalog-starter", {
  title: "Starter Catalog",
  description:
    "A small standalone catalog to edit: a workspace target, an app target, and a greeting module backed by one template file",
  visibility: "internal",
  on: [Registry],
  dependencies: [
    Catalog.requiresModule(StarterEffectApis, { on: Workspace.named("root") }),
  ],
  contributions: [
    Catalog.copy(
      "templates/catalog-starter/catalog/tokens.ts",
      Catalog.targetPath("catalog/tokens.ts"),
    ),
    Catalog.copy(
      "templates/catalog-starter/catalog/starter.ts",
      Catalog.targetPath("catalog/starter.ts"),
    ),
    Catalog.copy(
      "templates/catalog-starter/templates/workspace/package.json",
      Catalog.targetPath("templates/workspace/package.json"),
    ),
    Catalog.copy(
      "templates/catalog-starter/templates/app-greeting/src/greeting.ts",
      Catalog.targetPath("templates/app-greeting/src/greeting.ts"),
    ),
    catalogEntry("targets", "starterTargets"),
    catalogEntry("modules", "starterModules"),
  ],
});

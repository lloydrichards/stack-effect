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

export const StarterEffectApis = Catalog.module(previewEffectApis);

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
    ...Catalog.copyFiles("templates/catalog-starter", [
      "catalog/starter.ts",
      "templates/workspace/package.json",
      "templates/app-greeting/src/greeting.ts",
    ]),
    Catalog.typescript(Catalog.targetPath("catalog/index.ts"), {
      from: "./starter.ts",
      named: ["starter"],
    }).callArgument({
      target: "features",
      call: "Array.of",
      argument: "starter",
    }),
  ],
});

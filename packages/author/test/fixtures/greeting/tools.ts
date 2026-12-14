import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { App, Workspace } from "./src/targets";

const Oxlint = Catalog.module("lint-with-oxlint", {
  title: "Oxlint",
  description: "Lint the workspace with Oxlint",
  on: [Workspace],
  configures: { setting: "lint", value: "oxlint", defaultFor: ["bun"] },
  contributions: [Catalog.file(".oxlintrc.json", "{}")],
});

const Biome = Catalog.module("lint-with-biome", {
  title: "Biome",
  description: "Lint the workspace with Biome",
  on: [Workspace],
  configures: { setting: "lint", value: "biome" },
  contributions: [Catalog.file("biome.json", "{}")],
});

export default Catalog.define(
  "my-catalog",
  {},
  Effect.gen(function* () {
    yield* Workspace;
    yield* App;
    yield* Oxlint;
    yield* Biome;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer(".")));

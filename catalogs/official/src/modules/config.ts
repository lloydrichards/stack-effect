import * as Catalog from "@stack-effect/author";
import * as Targets from "../targetRegistry";

const configPackage = Catalog.packageJson(
  "packages/config-typescript/package.json",
);

export const VitePreset = Catalog.module("config-typescript-vite", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Vite TypeScript Preset",
  description: "Vite TypeScript preset for client applications",
  visibility: "internal",
  on: [Targets.React, Targets.Foldkit, Targets.Docs],
  contributions: [
    Catalog.copy(
      "templates/config-typescript-vite/packages/config-typescript/vite.json",
      "packages/config-typescript/vite.json",
    ),
    configPackage.export("./base.json", "./base.json"),
    configPackage.export("./vite.json", "./vite.json"),
  ],
});

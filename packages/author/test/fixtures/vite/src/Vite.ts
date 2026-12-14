import * as Catalog from "@stack-effect/author";
import { Docs, Foldkit, React } from "./targets";

const pkg = Catalog.packageJson("packages/config-typescript/package.json");

export const Vite = Catalog.module("config-typescript-vite", {
  title: "Vite TypeScript Preset",
  description: "Vite TypeScript preset for client applications",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [React, Foldkit, Docs],
  contributions: [
    Catalog.copy("presets/vite.json", "packages/config-typescript/vite.json"),
    pkg.export("./base.json", "./base.json"),
    pkg.export("./vite.json", "./vite.json"),
  ],
});

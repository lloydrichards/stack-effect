import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../../templates/", import.meta.url));

export const configModules = defineModules(import.meta.url, [
  {
    id: "config-typescript-vite",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Vite TypeScript Preset",
    description: "Vite TypeScript preset for client applications",
    visibility: "internal",
    supportedOn: [
      { _tag: "kind", kind: "client-react" },
      { _tag: "kind", kind: "client-foldkit" },
      { _tag: "kind", kind: "docs" },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "packages/config-typescript/vite.json",
        contents: template(
          "./config-typescript-vite/packages/config-typescript/vite.json",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "packages/config-typescript/package.json",
        field: "exports",
        name: "./base.json",
        value: "./base.json",
      },
      {
        _tag: "pkg-json-entry",
        path: "packages/config-typescript/package.json",
        field: "exports",
        name: "./vite.json",
        value: "./vite.json",
      },
    ],
  },
]);

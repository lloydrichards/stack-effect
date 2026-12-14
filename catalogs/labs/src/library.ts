import { defineModules, defineTargets } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../templates/", import.meta.url));

export const libraryTarget = defineTargets(import.meta.url, [
  {
    kind: "package-library",
    title: "Library",
    description: "A reusable TypeScript library with optional npm publishing",
    defaultName: "sdk",
    supportedRuntimes: ["bun", "node", "deno"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:#if noModule=package-library-publish}}{{stack:targetPath}}/README.md{{stack:/if}}",
        contents: template("./library/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./library/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./library/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "type-check",
        value: "tsc --noEmit",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value:
          "git clean -xdf .cache .turbo dist node_modules tsconfig.tsbuildinfo",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/package.d.ts",
        contents: template("./library/src/package.d.ts"),
      },
    ],
  },
]);

export const libraryPublish = defineModules(import.meta.url, [
  {
    id: "package-library-publish",
    supportedRuntimes: ["bun", "node"],
    title: "Publishable Library",
    description:
      "A small ESM library with compiled JavaScript and TypeScript declarations",
    supportedOn: [{ _tag: "kind", kind: "package-library" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.ts",
        contents: template("./library-publish/src/index.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.build.json",
        contents: template("./library-publish/tsconfig.build.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/clean.mjs",
        contents: template("./library-publish/scripts/clean.mjs"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/example.mjs",
        contents: template("./library-publish/scripts/example.mjs"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./library-publish/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: ".",
        value: "./dist/index.js",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "node scripts/clean.mjs && tsc -p tsconfig.build.json",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "pack",
        value: "npm run build && npm pack",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "tsc -p tsconfig.build.json --watch",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "example",
        value: "npm run build && node scripts/example.mjs",
      },
    ],
    nextSteps: [
      "Library: run `npm run example` from {{stack:targetPath}} to try the greeting, edit src/index.ts, then run `npm run pack` from {{stack:targetPath}}. Choose an npm package name in package.json and a license before publishing; see {{stack:targetPath}}/README.md. Node and npm are required for packaging.",
    ],
  },
]);

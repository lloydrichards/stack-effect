import * as Catalog from "@stack-effect/author";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

export const Library = Catalog.target({
  kind: "package-library",
  title: "Library",
  description: "A reusable TypeScript library with optional npm publishing",
  defaultName: "sdk",
  supportedRuntimes: ["bun", "node", "deno"],
  contributions: [
    Catalog.copy(
      "templates/library/README.md",
      "{{stack:#if noModule=package-library-publish}}{{stack:targetPath}}/README.md{{stack:/if}}",
      { conflictOnModify: true },
    ),
    Catalog.copy(
      "templates/library/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/library/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      { conflictOnModify: true },
    ),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script(
      "clean",
      "git clean -xdf .cache .turbo dist node_modules tsconfig.tsbuildinfo",
    ),
    Catalog.copy(
      "templates/library/src/package.d.ts",
      Catalog.targetPath("src/package.d.ts"),
    ),
  ],
});

export const PublishLibrary = Catalog.module("package-library-publish", {
  supportedRuntimes: ["bun", "node"],
  title: "Publishable Library",
  description:
    "A small ESM library with compiled JavaScript and TypeScript declarations",
  on: [Library],
  contributions: [
    ...[
      "src/index.ts",
      "tsconfig.build.json",
      "scripts/clean.mjs",
      "scripts/example.mjs",
      "README.md",
    ].map((file) =>
      Catalog.copy(
        `templates/library-publish/${file}`,
        Catalog.targetPath(file),
        { conflictOnModify: true },
      ),
    ),
    pkg.export(".", "./dist/index.js"),
    pkg.script("build", "node scripts/clean.mjs && tsc -p tsconfig.build.json"),
    pkg.script("pack", "npm run build && npm pack"),
    pkg.script("dev", "tsc -p tsconfig.build.json --watch"),
    pkg.script("example", "npm run build && node scripts/example.mjs"),
  ],
  nextSteps: [
    "Library: run `npm run example` from {{stack:targetPath}} to try the greeting, edit src/index.ts, then run `npm run pack` from {{stack:targetPath}}. Choose an npm package name in package.json and a license before publishing; see {{stack:targetPath}}/README.md. Node and npm are required for packaging.",
  ],
});

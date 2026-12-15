import * as Catalog from "@stack-effect/author";

export const Registry = Catalog.target({
  kind: "catalog",
  supportedRuntimes: Catalog.bunAndNode,
  title: "Catalog Registry",
  description:
    "A standalone Stack Effect catalog: TypeScript definitions and template files that build a v1 JSON document for a static host",
  defaultName: "registry",
  visibility: "public",
  requiredModules: ["catalog-starter"],
  contributions: [
    Catalog.copy(
      "templates/catalog/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/catalog/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      { conflictOnModify: true },
    ),
    ...Catalog.copyFiles("templates/catalog", [
      "README.md",
      "catalog/index.ts",
      "scripts/platform.ts",
      "scripts/build.ts",
      "scripts/validate.ts",
      "scripts/preview.ts",
    ]),
    // Template files are embedded byte for byte, so workspace tools must not
    // rewrite them. Each tool reads a nested config or ignore file here.
    ...Catalog.when(Catalog.User.format.is("oxfmt"), [
      Catalog.copy(
        "templates/catalog/_oxfmtrc.jsonc",
        Catalog.targetPath(".oxfmtrc.jsonc"),
      ),
    ]),
    ...Catalog.when(Catalog.User.format.is("dprint"), [
      Catalog.copy(
        "templates/catalog/dprint.json",
        Catalog.targetPath("dprint.json"),
      ),
    ]),
    ...Catalog.when(Catalog.User.lint.is("oxlint"), [
      Catalog.copy(
        "templates/catalog/_eslintignore",
        Catalog.targetPath(".eslintignore"),
      ),
    ]),
    ...Catalog.when(Catalog.User.lint.is("biome"), [
      Catalog.copy(
        "templates/catalog/biome.jsonc",
        Catalog.targetPath("biome.jsonc"),
      ),
    ]),
    ...Catalog.when(Catalog.User.format.is("biome"), [
      Catalog.copy(
        "templates/catalog/biome.jsonc",
        Catalog.targetPath("biome.jsonc"),
      ),
    ]),
  ],
  nextSteps: [
    "Catalog: in {{stack:targetPath}}, run `{{stack:packageManager}} run validate`, `{{stack:packageManager}} run preview app/:app-greeting`, and `{{stack:packageManager}} run build`",
  ],
});

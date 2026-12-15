import * as Catalog from "@stack-effect/author";

const toolConfig = (condition: Catalog.Condition, destination: string) =>
  Catalog.when(condition, [
    Catalog.copy(
      `templates/catalog/${destination.replace(/^\./, "_")}`,
      Catalog.targetPath(destination),
    ),
  ]);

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
      "templates/catalog/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      { conflictOnModify: true },
    ),
    // Existing registries may use a different entry format and matching scripts.
    ...Catalog.copyFiles(
      "templates/catalog",
      [
        "package.json",
        "README.md",
        "catalog/index.ts",
        "scripts/platform.ts",
        "scripts/build.ts",
        "scripts/validate.ts",
        "scripts/preview.ts",
      ],
      { createOnly: true },
    ),
    // Template files are embedded byte for byte, so workspace tools must not
    // rewrite them. Each tool reads a nested config or ignore file here.
    ...toolConfig(Catalog.User.format.is("oxfmt"), ".oxfmtrc.jsonc"),
    ...toolConfig(Catalog.User.format.is("dprint"), "dprint.json"),
    ...toolConfig(Catalog.User.lint.is("oxlint"), ".eslintignore"),
    ...toolConfig(Catalog.User.lint.is("biome"), "biome.jsonc"),
    ...toolConfig(Catalog.User.format.is("biome"), "biome.jsonc"),
  ],
  nextSteps: [
    "Catalog: in {{stack:targetPath}}, run `{{stack:packageManager}} run validate`, `{{stack:packageManager}} run preview app/:app-greeting`, and `{{stack:packageManager}} run build`",
  ],
});

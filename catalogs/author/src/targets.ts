import { defineTargets } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../templates/", import.meta.url));

const file = (path: string, source: string, conflictOnModify?: boolean) => {
  const contribution = {
    _tag: "file" as const,
    path,
    contents: template(source),
  };

  return conflictOnModify === undefined
    ? contribution
    : { ...contribution, conflictOnModify };
};

export const targetGroup = defineTargets(import.meta.url, [
  {
    kind: "catalog",
    supportedRuntimes: ["bun", "node"],
    title: "Catalog Registry",
    description:
      "A standalone Stack Effect catalog: TypeScript definitions and template files that build a v1 JSON document for a static host",
    defaultName: "registry",
    visibility: "public",
    requiredModules: ["catalog-starter"],
    contributions: [
      file("{{stack:targetPath}}/package.json", "./catalog/package.json"),
      file(
        "{{stack:targetPath}}/tsconfig.json",
        "./catalog/tsconfig.json",
        true,
      ),
      file("{{stack:targetPath}}/README.md", "./catalog/README.md"),
      file(
        "{{stack:targetPath}}/catalog/index.ts",
        "./catalog/catalog/index.ts",
      ),
      file(
        "{{stack:targetPath}}/scripts/platform.ts",
        "./catalog/scripts/platform.ts",
      ),
      file(
        "{{stack:targetPath}}/scripts/build.ts",
        "./catalog/scripts/build.ts",
      ),
      file(
        "{{stack:targetPath}}/scripts/validate.ts",
        "./catalog/scripts/validate.ts",
      ),
      file(
        "{{stack:targetPath}}/scripts/preview.ts",
        "./catalog/scripts/preview.ts",
      ),
      // Template files are embedded byte for byte, so workspace tools must not
      // rewrite them. Each tool reads a nested config or ignore file here.
      file(
        "{{stack:#if format=oxfmt}}{{stack:targetPath}}/.oxfmtrc.jsonc{{stack:/if}}",
        "./catalog/_oxfmtrc.jsonc",
      ),
      file(
        "{{stack:#if format=dprint}}{{stack:targetPath}}/dprint.json{{stack:/if}}",
        "./catalog/dprint.json",
      ),
      file(
        "{{stack:#if lint=oxlint}}{{stack:targetPath}}/.eslintignore{{stack:/if}}",
        "./catalog/_eslintignore",
      ),
      file(
        "{{stack:#if lint=biome}}{{stack:targetPath}}/biome.jsonc{{stack:/if}}",
        "./catalog/biome.jsonc",
      ),
      file(
        "{{stack:#if format=biome}}{{stack:targetPath}}/biome.jsonc{{stack:/if}}",
        "./catalog/biome.jsonc",
      ),
    ],
    nextSteps: [
      "Catalog: in {{stack:targetPath}}, run `{{stack:packageManager}} run validate`, `{{stack:packageManager}} run preview app/:app-greeting`, and `{{stack:packageManager}} run build`",
    ],
  },
]);

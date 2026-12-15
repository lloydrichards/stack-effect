// Docgen writes Markdown for Jekyll. The docs site supplies navigation and a table of contents.
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import author from "../../packages/author/package.json" with { type: "json" };

const modules = new URL(
  "../../packages/author/.temp/docgen/modules/",
  import.meta.url,
);

const pages = new URL(
  "../../apps/docs/app/content/author/api/",
  import.meta.url,
);

for (const [subpath, source] of Object.entries(author.exports)) {
  if (subpath === "." || !source?.endsWith(".ts")) continue;

  const name = basename(source, ".ts");
  const markdown = await readFile(new URL(name + ".ts.md", modules), "utf8");

  const content = markdown
    .replace(
      /^---\n[\s\S]*?\n---\n\n## .*? overview\n/u,
      `# ${name}\n\nImport from \`@stack-effect/author/${name}\`.\n`,
    )
    .replace(/\n---\n\n## Exports Grouped by Category\n[\s\S]*?\n---\n/u, "\n")
    .replace(/^# utils\n\n/mu, "")
    .replace(/^## ~~(.+?)~~/gmu, "## $1 (deprecated)");

  await writeFile(new URL(name.toLowerCase() + ".mdx", pages), content);
}

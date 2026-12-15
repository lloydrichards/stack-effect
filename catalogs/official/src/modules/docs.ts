import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";

const pkg = Catalog.packageJson();

const docsPages = Catalog.typescript(Catalog.targetPath("app/docs-pages.ts"));

const Mermaid = Catalog.module("docs-mermaid", {
  title: "Mermaid Diagrams",
  description: "Render Mermaid diagrams from fenced blocks in MDX guides",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    Catalog.copyAll("templates/docs-mermaid", {
      conflictOnModify: true,
    }),
    pkg.dependency("mermaid", "^12.3.0"),
    pkg.dependency("mdx-mermaid", "^2.0.4"),
    Catalog.typescript(Catalog.targetPath("vite.config.ts"), {
      from: "mdx-mermaid",
      default: "mdxMermaid",
    }).callArgument({
      target: "docsMdx",
      call: "configureMdx",
      argument: "mdxMermaid",
    }),
    Catalog.typescript(Catalog.targetPath("app/routes/docs.tsx"), {
      from: "../components/mermaid",
      named: ["Mermaid"],
    }).objectField({
      target: "components",
      call: "defineComponents",
      field: "mermaid",
      value: "Mermaid",
    }),
    docsPages.objectField({
      target: "docsPages",
      call: "defineDocsPages",
      field: "diagrams",
      value:
        '{"slug": "diagrams", "title": "Diagrams", "file": "content/diagrams.mdx"}',
    }),
  ],
});

const ApiReference = Catalog.module("docs-api-reference", {
  title: "TypeScript API Reference",
  description:
    "Generate a browsable list of TypeScript exports from your library entry points",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    ...Catalog.copyFiles(
      "templates/docs-api-reference",
      [
        "app/content/reference/api.mdx",
        "app/components/api-exports.tsx",
        "app/lib/api-exports.json",
        "scripts/generate-api-reference.ts",
      ],
      {
        conflictOnModify: true,
      },
    ),
    pkg.devDependency("@effect/platform-bun", EFFECT_VERSION),
    pkg.devDependency("ts-morph", "^28.0.0"),
    pkg.script("docs:api", "bun run scripts/generate-api-reference.ts"),
    docsPages.objectField({
      target: "docsPages",
      call: "defineDocsPages",
      field: "apiReference",
      value:
        '{"slug": "reference/api", "title": "API reference", "file": "content/reference/api.mdx"}',
    }),
  ],
});

const sitePages = Catalog.typescript(Catalog.targetPath("app/site-pages.ts"));

const HeaderPages = Catalog.module("docs-header-pages", {
  title: "Home and About Pages",
  description:
    "Add a product homepage and an About page alongside the handbook",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    ...Catalog.copyFiles(
      "templates/docs-header-pages",
      ["app/routes/product-home.tsx", "app/routes/about.tsx"],
      {
        conflictOnModify: true,
      },
    ),
    sitePages.objectField({
      target: "sitePages",
      call: "defineSitePages",
      field: "home",
      value: '{"slug": "", "title": "Home", "file": "routes/product-home.tsx"}',
    }),
    sitePages.objectField({
      target: "sitePages",
      call: "defineSitePages",
      field: "about",
      value: '{"slug": "about", "title": "About", "file": "routes/about.tsx"}',
    }),
  ],
});

const WorkerDemo = Catalog.module("docs-worker-demo", {
  title: "Interactive Worker Demo",
  description:
    "Embed a browser worker demo in MDX with streamed validation results",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    ...Catalog.copyFiles(
      "templates/docs-worker-demo",
      [
        "app/content/worker-demo.mdx",
        "app/components/import-validation-demo.tsx",
        "app/lib/import-validation-worker.ts",
        "app/workers/import-validation/domain.ts",
      ],
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-worker-demo/app/workers/import-validation/import-validation.worker.ts",
      Catalog.targetPath(
        "app/workers/import-validation/import-validation.worker.ts",
      ),
      {
        conflictOnModify: true,
      },
    ),
    pkg.dependency("effect", EFFECT_VERSION),
    pkg.dependency("@effect/atom-react", EFFECT_VERSION),
    pkg.dependency("@effect/platform-browser", EFFECT_VERSION),
    docsPages.objectField({
      target: "docsPages",
      call: "defineDocsPages",
      field: "workerDemo",
      value:
        '{"slug": "worker-demo", "title": "Interactive demo", "file": "content/worker-demo.mdx"}',
    }),
  ],
});

export const docsModules = Effect.gen(function* () {
  yield* Mermaid;
  yield* ApiReference;
  yield* HeaderPages;
  yield* WorkerDemo;
});

import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const Mermaid = Catalog.module("docs-mermaid", {
  title: "Mermaid Diagrams",
  description: "Render Mermaid diagrams from fenced blocks in MDX guides",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    Catalog.copy(
      "templates/docs-mermaid/app/components/mermaid.tsx",
      Catalog.targetPath("app/components/mermaid.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-mermaid/app/content/diagrams.mdx",
      Catalog.targetPath("app/content/diagrams.mdx"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.dependency("mermaid", "^12.3.0"),
    pkg.dependency("mdx-mermaid", "^2.0.4"),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("vite.config.ts"),
      targetVariable: "docsMdx",
      functionName: "configureMdx",
      argument: "mdxMermaid",
      import: {
        moduleSpecifier: "mdx-mermaid",
        defaultImport: "mdxMermaid",
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/routes/docs.tsx"),
      targetVariable: "components",
      functionName: "defineComponents",
      field: "mermaid",
      value: "Mermaid",
      import: {
        moduleSpecifier: "../components/mermaid",
        namedImports: ["Mermaid"],
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/docs-pages.ts"),
      targetVariable: "docsPages",
      functionName: "defineDocsPages",
      field: "diagrams",
      value:
        '{"slug": "diagrams", "title": "Diagrams", "file": "content/diagrams.mdx"}',
    },
  ],
});

const ApiReference = Catalog.module("docs-api-reference", {
  title: "TypeScript API Reference",
  description:
    "Generate a browsable list of TypeScript exports from your library entry points",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    Catalog.copy(
      "templates/docs-api-reference/app/content/reference/api.mdx",
      Catalog.targetPath("app/content/reference/api.mdx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-api-reference/app/components/api-exports.tsx",
      Catalog.targetPath("app/components/api-exports.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-api-reference/app/lib/api-exports.json",
      Catalog.targetPath("app/lib/api-exports.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-api-reference/scripts/generate-api-reference.ts",
      Catalog.targetPath("scripts/generate-api-reference.ts"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.devDependency("@effect/platform-bun", EFFECT_VERSION),
    pkg.devDependency("ts-morph", "^28.0.0"),
    pkg.script("docs:api", "bun run scripts/generate-api-reference.ts"),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/docs-pages.ts"),
      targetVariable: "docsPages",
      functionName: "defineDocsPages",
      field: "apiReference",
      value:
        '{"slug": "reference/api", "title": "API reference", "file": "content/reference/api.mdx"}',
    },
  ],
});

const HeaderPages = Catalog.module("docs-header-pages", {
  title: "Home and About Pages",
  description:
    "Add a product homepage and an About page alongside the handbook",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    Catalog.copy(
      "templates/docs-header-pages/app/routes/product-home.tsx",
      Catalog.targetPath("app/routes/product-home.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-header-pages/app/routes/about.tsx",
      Catalog.targetPath("app/routes/about.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/site-pages.ts"),
      targetVariable: "sitePages",
      functionName: "defineSitePages",
      field: "home",
      value: '{"slug": "", "title": "Home", "file": "routes/product-home.tsx"}',
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/site-pages.ts"),
      targetVariable: "sitePages",
      functionName: "defineSitePages",
      field: "about",
      value: '{"slug": "about", "title": "About", "file": "routes/about.tsx"}',
    },
  ],
});

const WorkerDemo = Catalog.module("docs-worker-demo", {
  title: "Interactive Worker Demo",
  description:
    "Embed a browser worker demo in MDX with streamed validation results",
  supportedRuntimes: ["bun"],
  on: [Targets.Docs],
  contributions: [
    Catalog.copy(
      "templates/docs-worker-demo/app/content/worker-demo.mdx",
      Catalog.targetPath("app/content/worker-demo.mdx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-worker-demo/app/components/import-validation-demo.tsx",
      Catalog.targetPath("app/components/import-validation-demo.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-worker-demo/app/lib/import-validation-worker.ts",
      Catalog.targetPath("app/lib/import-validation-worker.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs-worker-demo/app/workers/import-validation/domain.ts",
      Catalog.targetPath("app/workers/import-validation/domain.ts"),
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
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("app/docs-pages.ts"),
      targetVariable: "docsPages",
      functionName: "defineDocsPages",
      field: "workerDemo",
      value:
        '{"slug": "worker-demo", "title": "Interactive demo", "file": "content/worker-demo.mdx"}',
    },
  ],
});

export const docsModules = Effect.gen(function* () {
  yield* Mermaid;
  yield* ApiReference;
  yield* HeaderPages;
  yield* WorkerDemo;
});

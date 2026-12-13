import { defineTargets, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import {
  database,
  deployment,
  labsGuides,
  mcp,
  telemetry,
  testing,
  workspaceGuideSection,
} from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const denoFfiScript = (moduleId: string, name: string, value: string) =>
  [
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: `{{stack:#if noModule=${moduleId}}}${name}{{stack:/if}}`,
      value,
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: `{{stack:#if module=${moduleId}}}${name}{{stack:/if}}`,
      value: value.replace("--allow-write", "--allow-write --allow-ffi"),
    },
  ] as const;

const packageContributions = [
  {
    _tag: "file",
    path: "{{stack:#if noModule=package-library}}{{stack:targetPath}}/README.md{{stack:/if}}",
    contents: template("./package/README.md"),
    conflictOnModify: true,
  },
  {
    _tag: "file",
    path: "{{stack:targetPath}}/package.json",
    contents: template("./package/package.json"),
  },
  {
    _tag: "file",
    path: "{{stack:targetPath}}/tsconfig.json",
    contents: template("./package/tsconfig.json"),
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
] as const;

const specializedPackageContributions = [
  ...packageContributions,
  {
    _tag: "file",
    path: "{{stack:targetPath}}/src/package.d.ts",
    contents: template("./package/src/package.d.ts"),
  },
] as const;

export const targetGroup = defineTargets(import.meta.url, [
  {
    kind: "workspace",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Project Initialization",
    description:
      "Set up a new project with recommended structure and configuration",
    visibility: "internal",
    requiredModules: ["workspace-agents-md"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./workspace/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "markdown-index",
        path: "{{stack:targetPath}}/.docs/README.md",
        contents: template("./workspace/project-guides.md"),
        previousParagraphs: [
          "You can edit guide headings and text. Keep the HTML comments around each section so `stack-effect add` recognizes your edits when it adds another section.",
          "[Browse the guides in this checkout](./), or run `rg --files .docs` from the workspace root. Telemetry modules add their instructions to `.docs/development/telemetry.md`.",
          "For installation and package locations, see the [project README](../README.md).",
        ],
        guides: [
          database,
          deployment,
          mcp,
          telemetry,
          testing,
          ...Object.values(labsGuides),
        ],
      },
      {
        ...workspaceGuideSection(
          telemetry,
          "basics",
          "./workspace/telemetry/basics.md",
        ),
        when: "telemetryEnabled",
      },
      {
        ...workspaceGuideSection(
          telemetry,
          "signal-logs",
          "./workspace/telemetry/signal-logs.md",
        ),
        when: "telemetryLogs",
      },
      {
        ...workspaceGuideSection(
          telemetry,
          "signal-metrics",
          "./workspace/telemetry/signal-metrics.md",
        ),
        when: "telemetryMetrics",
      },
      {
        ...workspaceGuideSection(
          telemetry,
          "signal-traces",
          "./workspace/telemetry/signal-traces.md",
        ),
        when: "telemetryTraces",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.gitignore",
        contents: template("./workspace/_gitignore"),
        previousContents: template("./workspace/_gitignore.before-references"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./workspace/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:#if runtime=deno}}{{stack:targetPath}}/deno.json{{stack:/if}}",
        contents: template("./workspace/deno.json"),
      },
      {
        _tag: "file",
        path: "{{stack:#if packageManager=pnpm}}{{stack:targetPath}}/pnpm-workspace.yaml{{stack:/if}}",
        contents: template("./workspace/pnpm-workspace.yaml"),
      },
      {
        _tag: "file",
        path: "{{stack:#if packageManager=bun}}{{stack:targetPath}}/bunfig.toml{{stack:/if}}",
        contents: template("./workspace/bunfig.toml"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./workspace/tsconfig.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/packages/config-typescript/base.json",
        contents: template("./workspace/packages/config-typescript/base.json"),
      },
      {
        _tag: "tsconfig-effect-unstable-apis",
        path: "{{stack:targetPath}}/packages/config-typescript/base.json",
        modules: [],
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/packages/config-typescript/package.json",
        contents: template(
          "./workspace/packages/config-typescript/package.json",
        ),
      },
    ],
  },

  {
    kind: "cloudflare-worker",
    placement: { root: "apps", defaultDirectory: "cloudflare-worker-api" },
    title: "Cloudflare HTTP Worker",
    description: "Effect HTTP API with optional Alchemy deployment",
    defaultName: "api",
    supportedRuntimes: ["bun", "node"],
    requiredModules: ["cloudflare-worker-http"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./cloudflare-worker/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./cloudflare-worker/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./cloudflare-worker/tsconfig.json"),
      },
    ],
  },

  {
    kind: "client-react",
    placement: { root: "apps", defaultDirectory: "client" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "React Client",
    description: "A frontend application built with React",
    defaultName: "",
    requiredModules: ["config-typescript-vite"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./client-react/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./client-react/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/index.html",
        contents: template("./client-react/index.html"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/components.json",
        contents: template("./client-react/components.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/main.tsx",
        contents: template("./client-react/src/main.tsx"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/app.tsx",
        contents: template("./client-react/src/app.tsx"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.css",
        contents: template("./client-react/src/index.css"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vite.config.ts",
        contents: template("./client-react/vite.config.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.config.json",
        contents: template("./client-react/tsconfig.config.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/utils.ts",
        contents: template("./client-react/src/lib/utils.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        contents: template("./client-react/src/lib/atom.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/components/theme-toggle.tsx",
        contents: template("./client-react/src/components/theme-toggle.tsx"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/vite-env.d.ts",
        contents: template("./client-react/src/vite-env.d.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./client-react/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "vite build",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "vite --host --clearScreen false",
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
        name: "preview",
        value: "vite preview",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value: "git clean -xdf .cache .turbo dist node_modules",
      },
    ],
    scripts: [
      {
        label: "Install shadcn client components",
        command:
          "{{stack:#if runtime=deno}}deno run -A npm:shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}{{stack:#if runtime=bun}}bunx shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}{{stack:#if runtime=node}}bunx shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}",
      },
    ],
  },

  {
    kind: "docs",
    placement: { root: "apps", defaultDirectory: "docs" },
    title: "Documentation Site",
    description: "A static MDX documentation site with React and shadcn",
    defaultName: "",
    supportedRuntimes: ["bun"],
    requiredModules: ["config-typescript-vite"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./docs/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.gitignore",
        contents: template("./docs/_gitignore"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./docs/package.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./docs/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/components.json",
        contents: template("./docs/components.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vite.config.ts",
        contents: template("./docs/vite.config.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/react-router.config.ts",
        contents: template("./docs/react-router.config.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/app.css",
        contents: template("./docs/app/app.css"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/typeset.css",
        contents: template("./docs/app/typeset.css"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/components/callout.tsx",
        contents: template("./docs/app/components/callout.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/components/code-block.tsx",
        contents: template("./docs/app/components/code-block.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/components/theme-toggle.tsx",
        contents: template("./docs/app/components/theme-toggle.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/components/ui/button.tsx",
        contents: template("./docs/app/components/ui/button.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/content/getting-started.mdx",
        contents: template("./docs/app/content/getting-started.mdx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/content/index.mdx",
        contents: template("./docs/app/content/index.mdx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/docs-pages.ts",
        contents: template("./docs/app/docs-pages.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/site-pages.ts",
        contents: template("./docs/app/site-pages.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/lib/rehype-toc.ts",
        contents: template("./docs/app/lib/rehype-toc.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/lib/utils.ts",
        contents: template("./docs/app/lib/utils.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/root.tsx",
        contents: template("./docs/app/root.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/routes.ts",
        contents: template("./docs/app/routes.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/routes/docs.tsx",
        contents: template("./docs/app/routes/docs.tsx"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/app/routes/home.tsx",
        contents: template("./docs/app/routes/home.tsx"),
        conflictOnModify: true,
      },
    ],
    nextSteps: [
      "Documentation Site: run `bun run --cwd {{stack:targetPath}} dev` to start writing guides.",
    ],
  },

  {
    kind: "client-foldkit",
    placement: { root: "apps", defaultDirectory: "client" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Foldkit Client",
    description: "A frontend application built with Foldkit (Elm Architecture)",
    defaultName: "",
    requiredModules: ["config-typescript-vite"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./client-foldkit/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./client-foldkit/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/index.html",
        contents: template("./client-foldkit/index.html"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/public/theme-init.js",
        contents: template("./client-foldkit/public/theme-init.js"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/entry.ts",
        contents: template("./client-foldkit/src/entry.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/main.ts",
        contents: template("./client-foldkit/src/main.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/theme.ts",
        contents: template("./client-foldkit/src/features/theme.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/lib/compose.ts",
        contents: template("./client-foldkit/src/lib/compose.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/styles.css",
        contents: template("./client-foldkit/src/styles.css"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vite.config.ts",
        contents: template("./client-foldkit/vite.config.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.config.json",
        contents: template("./client-react/tsconfig.config.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./client-foldkit/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "vite build",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "vite --host --port 5174 --clearScreen false",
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
        name: "preview",
        value: "vite preview",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value: "git clean -xdf .cache .turbo dist node_modules",
      },
    ],
  },

  {
    kind: "server",
    placement: { root: "apps", defaultDirectory: "server-api" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Server",
    description: "An Effect HTTP API server",
    defaultName: "api",
    requiredModules: ["server-http-api"],
    contributions: [
      envExample("PORT", {
        group: "Server",
        value: "9000",
      }),
      envExample("HOST", {
        group: "Server",
        value: "0.0.0.0",
        commented: true,
      }),
      envExample("IDLE_TIMEOUT", {
        group: "Server",
        value: "120",
        commented: true,
      }),
      envExample("ALLOWED_ORIGINS", {
        group: "Server",
        value: "http://localhost:3000",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./server/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./server/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.ts",
        contents: template("./server/src/index.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/ServerConfig.ts",
        contents: template("./server/src/ServerConfig.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./server/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}esbuild{{stack:/if}}",
        value: "^0.28.2",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}tsx{{stack:/if}}",
        value: "^4.23.15",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value:
          "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --allow-ffi --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=bun}}dev{{stack:/if}}{{stack:#if runtime=node}}dev{{stack:/if}}",
        value:
          "{{stack:#if runtime=bun}}bun run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=deno}}dev{{stack:/if}}",
        value:
          "deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write{{stack:#if module=server-cluster-counter}} --allow-ffi{{stack:/if}}{{stack:#if module=server-sqlite-dev-permission}} --allow-ffi{{stack:/if}} src/index.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=bun}}dev:watch{{stack:/if}}{{stack:#if runtime=node}}dev:watch{{stack:/if}}",
        value:
          "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=deno}}dev:watch{{stack:/if}}",
        value:
          "deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write{{stack:#if module=server-cluster-counter}} --allow-ffi{{stack:/if}}{{stack:#if module=server-sqlite-dev-permission}} --allow-ffi{{stack:/if}} src/index.ts",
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
        value: "git clean -xdf .cache .turbo dist node_modules",
      },
    ],
  },

  {
    kind: "server-mcp",
    placement: { root: "apps", defaultDirectory: "server-mcp" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "MCP Server",
    description:
      "A Model Context Protocol server with composable tools, prompts, resources, and agent skills",
    defaultName: "",
    requiredModules: [],
    contributions: [
      envExample("MCP_PORT", {
        group: "MCP",
        value: "9009",
      }),
      envExample("MCP_HOST", {
        group: "MCP",
        value: "0.0.0.0",
        commented: true,
      }),
      envExample("MCP_ALLOWED_ORIGINS", {
        group: "MCP",
        value: "http://localhost:3000",
      }),
      envExample("MCP_MAX_SESSIONS", {
        group: "MCP",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./server-mcp/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./server/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.ts",
        contents: template("./server-mcp/src/index.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/observability/McpOperationMetrics.ts",
        contents: template(
          "./server-mcp/src/observability/McpOperationMetrics.ts",
        ),
        when: "telemetryMetrics",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./server/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}esbuild{{stack:/if}}",
        value: "^0.28.2",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}tsx{{stack:/if}}",
        value: "^4.23.15",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value:
          "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value:
          "{{stack:#if runtime=bun}}bun run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev:watch",
        value:
          "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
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
        value: "git clean -xdf .cache .turbo dist node_modules",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=bun}}inspector{{stack:/if}}{{stack:#if runtime=node}}inspector{{stack:/if}}",
        value: "bun run dev & sleep 2 && npx @mcpjam/inspector@latest; kill %1",
      },
    ],
    nextSteps: [
      "MCP Server: run `{{stack:#if runtime=deno}}deno task --filter {{stack:packageName}} dev{{stack:/if}}{{stack:#if runtime=bun}}bun dev --filter={{stack:packageName}}{{stack:/if}}{{stack:#if runtime=node}}bun dev --filter={{stack:packageName}}{{stack:/if}}` and connect an MCP client to http://localhost:9009/mcp{{stack:#if runtime=bun}}, or run `bun --filter={{stack:packageName}} run inspector` to open MCPJam Inspector{{stack:/if}}{{stack:#if runtime=node}}, or run `bun --filter={{stack:packageName}} run inspector` to open MCPJam Inspector{{stack:/if}}.",
    ],
  },

  {
    kind: "cli",
    placement: { root: "apps", defaultDirectory: "cli-app" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "CLI",
    description: "A command-line interface application",
    defaultName: "app",
    requiredModules: ["cli-command-hello"],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./cli/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/package.json",
        contents: template("./cli/package.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.ts",
        contents: template("./cli/src/index.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: template("./server/tsconfig.json"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}esbuild{{stack:/if}}",
        value: "^0.28.2",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}tsx{{stack:/if}}",
        value: "^4.23.15",
      },
      ...denoFfiScript(
        "cli-workflow-receipt",
        "build",
        "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
      ),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value:
          "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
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
        value: "git clean -xdf .cache .turbo dist node_modules",
      },
    ],
  },

  {
    kind: "package",
    placement: { root: "packages", defaultDirectory: "library" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Shared Package",
    visibility: "internal",
    description: "A shared library package for code reuse across targets",
    defaultName: "library",
    requiredModules: [],
    contributions: packageContributions,
  },
  {
    kind: "package-ai",
    placement: { root: "packages", defaultDirectory: "ai" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Package",
    description: "Shared model setup, AI services, and toolkits",
    defaultName: "ai",
    contributions: specializedPackageContributions,
  },
  {
    kind: "package-db",
    placement: { root: "packages", defaultDirectory: "db" },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Database Package",
    description: "Shared database providers, migrations, and repositories",
    defaultName: "db",
    contributions: specializedPackageContributions,
  },
]);

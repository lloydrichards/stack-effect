import * as Catalog from "@stack-effect/author";
import {
  database,
  deployment,
  labsGuides,
  mcp,
  telemetry,
  testing,
  workspaceGuideSection,
} from "./workspaceGuides";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const denoFfiScript = (moduleId: string, name: string, value: string) =>
  [
    pkg.script(`{{stack:#if noModule=${moduleId}}}${name}{{stack:/if}}`, value),
    pkg.script(
      `{{stack:#if module=${moduleId}}}${name}{{stack:/if}}`,
      value.replace("--allow-write", "--allow-write --allow-ffi"),
    ),
  ] as const;

const packageContributions = [
  Catalog.copy(
    "templates/package/README.md",
    "{{stack:#if noModule=package-library}}{{stack:targetPath}}/README.md{{stack:/if}}",
    {
      conflictOnModify: true,
    },
  ),
  Catalog.copy(
    "templates/package/package.json",
    Catalog.targetPath("package.json"),
  ),
  Catalog.copy(
    "templates/package/tsconfig.json",
    Catalog.targetPath("tsconfig.json"),
    {
      conflictOnModify: true,
    },
  ),
  pkg.script("type-check", "tsc --noEmit"),
  pkg.script(
    "clean",
    "git clean -xdf .cache .turbo dist node_modules tsconfig.tsbuildinfo",
  ),
] as const;

const specializedPackageContributions = [
  ...packageContributions,
  Catalog.copy(
    "templates/package/src/package.d.ts",
    Catalog.targetPath("src/package.d.ts"),
  ),
] as const;

export const Workspace = Catalog.target({
  kind: "workspace",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Project Initialization",
  description:
    "Set up a new project with recommended structure and configuration",
  visibility: "internal",
  requiredModules: ["workspace-agents-md"],
  contributions: [
    Catalog.copy(
      "templates/workspace/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    {
      _tag: "markdown-index",
      path: Catalog.targetPath(".docs/README.md"),
      contents: Catalog.template("templates/workspace/project-guides.md"),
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
    Catalog.copy(
      "templates/workspace/_gitignore",
      Catalog.targetPath(".gitignore"),
      {
        previousContents: Catalog.template(
          "templates/workspace/_gitignore.before-references",
        ),
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/workspace/package.json",
      Catalog.targetPath("package.json"),
    ),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      Catalog.copy(
        "templates/workspace/deno.json",
        Catalog.targetPath("deno.json"),
      ),
    ]),
    ...Catalog.when(Catalog.User.packageManager.is("pnpm"), [
      Catalog.copy(
        "templates/workspace/pnpm-workspace.yaml",
        Catalog.targetPath("pnpm-workspace.yaml"),
      ),
    ]),
    ...Catalog.when(Catalog.User.packageManager.is("bun"), [
      Catalog.copy(
        "templates/workspace/bunfig.toml",
        Catalog.targetPath("bunfig.toml"),
      ),
    ]),
    Catalog.copy(
      "templates/workspace/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
    ),
    Catalog.copy(
      "templates/workspace/packages/config-typescript/base.json",
      Catalog.targetPath("packages/config-typescript/base.json"),
    ),
    {
      _tag: "tsconfig-effect-unstable-apis",
      path: Catalog.targetPath("packages/config-typescript/base.json"),
      modules: [],
    },
    Catalog.copy(
      "templates/workspace/packages/config-typescript/package.json",
      Catalog.targetPath("packages/config-typescript/package.json"),
    ),
  ],
});

export const CloudflareWorker = Catalog.target({
  kind: "cloudflare-worker",
  placement: {
    root: "apps",
    defaultDirectory: "cloudflare-worker-api",
  },
  title: "Cloudflare HTTP Worker",
  description: "Effect HTTP API with optional Alchemy deployment",
  defaultName: "api",
  supportedRuntimes: ["bun", "node"],
  requiredModules: ["cloudflare-worker-http"],
  contributions: [
    Catalog.copy(
      "templates/cloudflare-worker/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/cloudflare-worker/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/cloudflare-worker/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
    ),
  ],
});

export const React = Catalog.target({
  kind: "client-react",
  placement: {
    root: "apps",
    defaultDirectory: "client",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "React Client",
  description: "A frontend application built with React",
  defaultName: "",
  requiredModules: ["config-typescript-vite"],
  contributions: [
    Catalog.copy(
      "templates/client-react/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/client-react/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/client-react/index.html",
      Catalog.targetPath("index.html"),
    ),
    Catalog.copy(
      "templates/client-react/components.json",
      Catalog.targetPath("components.json"),
    ),
    Catalog.copy(
      "templates/client-react/src/main.tsx",
      Catalog.targetPath("src/main.tsx"),
    ),
    Catalog.copy(
      "templates/client-react/src/app.tsx",
      Catalog.targetPath("src/app.tsx"),
    ),
    Catalog.copy(
      "templates/client-react/src/index.css",
      Catalog.targetPath("src/index.css"),
    ),
    Catalog.copy(
      "templates/client-react/vite.config.ts",
      Catalog.targetPath("vite.config.ts"),
    ),
    Catalog.copy(
      "templates/client-react/tsconfig.config.json",
      Catalog.targetPath("tsconfig.config.json"),
    ),
    Catalog.copy(
      "templates/client-react/src/lib/utils.ts",
      Catalog.targetPath("src/lib/utils.ts"),
    ),
    Catalog.copy(
      "templates/client-react/src/lib/atom.ts",
      Catalog.targetPath("src/lib/atom.ts"),
      {
        createOnly: true,
      },
    ),
    Catalog.copy(
      "templates/client-react/src/components/theme-toggle.tsx",
      Catalog.targetPath("src/components/theme-toggle.tsx"),
    ),
    Catalog.copy(
      "templates/client-react/src/vite-env.d.ts",
      Catalog.targetPath("src/vite-env.d.ts"),
    ),
    Catalog.copy(
      "templates/client-react/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.script("build", "vite build"),
    pkg.script("dev", "vite --host --clearScreen false"),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script("preview", "vite preview"),
    pkg.script("clean", "git clean -xdf .cache .turbo dist node_modules"),
  ],
  scripts: [
    {
      label: "Install shadcn client components",
      command:
        "{{stack:#if runtime=deno}}deno run -A npm:shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}{{stack:#if runtime=bun}}bunx shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}{{stack:#if runtime=node}}bunx shadcn@latest add button card input switch --yes --overwrite{{stack:/if}}",
    },
  ],
});

export const Docs = Catalog.target({
  kind: "docs",
  placement: {
    root: "apps",
    defaultDirectory: "docs",
  },
  title: "Documentation Site",
  description: "A static MDX documentation site with React and shadcn",
  defaultName: "",
  supportedRuntimes: ["bun"],
  requiredModules: ["config-typescript-vite"],
  contributions: [
    Catalog.copy("templates/docs/README.md", Catalog.targetPath("README.md"), {
      conflictOnModify: true,
    }),
    Catalog.copy(
      "templates/docs/_gitignore",
      Catalog.targetPath(".gitignore"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/package.json",
      Catalog.targetPath("package.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/components.json",
      Catalog.targetPath("components.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/vite.config.ts",
      Catalog.targetPath("vite.config.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/react-router.config.ts",
      Catalog.targetPath("react-router.config.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/app.css",
      Catalog.targetPath("app/app.css"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/typeset.css",
      Catalog.targetPath("app/typeset.css"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/components/callout.tsx",
      Catalog.targetPath("app/components/callout.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/components/code-block.tsx",
      Catalog.targetPath("app/components/code-block.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/components/theme-toggle.tsx",
      Catalog.targetPath("app/components/theme-toggle.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/components/ui/button.tsx",
      Catalog.targetPath("app/components/ui/button.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/content/getting-started.mdx",
      Catalog.targetPath("app/content/getting-started.mdx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/content/index.mdx",
      Catalog.targetPath("app/content/index.mdx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/docs-pages.ts",
      Catalog.targetPath("app/docs-pages.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/site-pages.ts",
      Catalog.targetPath("app/site-pages.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/lib/rehype-toc.ts",
      Catalog.targetPath("app/lib/rehype-toc.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/lib/utils.ts",
      Catalog.targetPath("app/lib/utils.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/root.tsx",
      Catalog.targetPath("app/root.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/routes.ts",
      Catalog.targetPath("app/routes.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/routes/docs.tsx",
      Catalog.targetPath("app/routes/docs.tsx"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/docs/app/routes/home.tsx",
      Catalog.targetPath("app/routes/home.tsx"),
      {
        conflictOnModify: true,
      },
    ),
  ],
  nextSteps: [
    "Documentation Site: run `bun run --cwd {{stack:targetPath}} dev` to start writing guides.",
  ],
});

export const Foldkit = Catalog.target({
  kind: "client-foldkit",
  placement: {
    root: "apps",
    defaultDirectory: "client",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Foldkit Client",
  description: "A frontend application built with Foldkit (Elm Architecture)",
  defaultName: "",
  requiredModules: ["config-typescript-vite"],
  contributions: [
    Catalog.copy(
      "templates/client-foldkit/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/client-foldkit/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/client-foldkit/index.html",
      Catalog.targetPath("index.html"),
    ),
    Catalog.copy(
      "templates/client-foldkit/public/theme-init.js",
      Catalog.targetPath("public/theme-init.js"),
    ),
    Catalog.copy(
      "templates/client-foldkit/src/entry.ts",
      Catalog.targetPath("src/entry.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit/src/main.ts",
      Catalog.targetPath("src/main.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit/src/features/theme.ts",
      Catalog.targetPath("src/features/theme.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit/src/lib/compose.ts",
      Catalog.targetPath("src/lib/compose.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit/src/styles.css",
      Catalog.targetPath("src/styles.css"),
    ),
    Catalog.copy(
      "templates/client-foldkit/vite.config.ts",
      Catalog.targetPath("vite.config.ts"),
    ),
    Catalog.copy(
      "templates/client-react/tsconfig.config.json",
      Catalog.targetPath("tsconfig.config.json"),
    ),
    Catalog.copy(
      "templates/client-foldkit/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.script("build", "vite build"),
    pkg.script("dev", "vite --host --port 5174 --clearScreen false"),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script("preview", "vite preview"),
    pkg.script("clean", "git clean -xdf .cache .turbo dist node_modules"),
  ],
});

export const Server = Catalog.target({
  kind: "server",
  placement: {
    root: "apps",
    defaultDirectory: "server-api",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Server",
  description: "An Effect HTTP API server",
  defaultName: "api",
  requiredModules: ["server-http-api"],
  contributions: [
    Catalog.envExample("PORT", {
      group: "Server",
      value: "9000",
    }),
    Catalog.envExample("HOST", {
      group: "Server",
      value: "0.0.0.0",
      commented: true,
    }),
    Catalog.envExample("IDLE_TIMEOUT", {
      group: "Server",
      value: "120",
      commented: true,
    }),
    Catalog.envExample("ALLOWED_ORIGINS", {
      group: "Server",
      value: "http://localhost:3000",
    }),
    Catalog.copy(
      "templates/server/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/server/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/server/src/index.ts",
      Catalog.targetPath("src/index.ts"),
    ),
    Catalog.copy(
      "templates/server/src/ServerConfig.ts",
      Catalog.targetPath("src/ServerConfig.ts"),
    ),
    Catalog.copy(
      "templates/server/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("esbuild", "^0.28.2"),
    ]),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("tsx", "^4.23.15"),
    ]),
    pkg.script(
      "build",
      "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --allow-ffi --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
    ),
    pkg.script(
      "{{stack:#if runtime=bun}}dev{{stack:/if}}{{stack:#if runtime=node}}dev{{stack:/if}}",
      "{{stack:#if runtime=bun}}bun run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}",
    ),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      pkg.script(
        "dev",
        "deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write{{stack:#if module=server-cluster-counter}} --allow-ffi{{stack:/if}}{{stack:#if module=server-sqlite-dev-permission}} --allow-ffi{{stack:/if}} src/index.ts",
      ),
    ]),
    pkg.script(
      "{{stack:#if runtime=bun}}dev:watch{{stack:/if}}{{stack:#if runtime=node}}dev:watch{{stack:/if}}",
      "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}",
    ),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      pkg.script(
        "dev:watch",
        "deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write{{stack:#if module=server-cluster-counter}} --allow-ffi{{stack:/if}}{{stack:#if module=server-sqlite-dev-permission}} --allow-ffi{{stack:/if}} src/index.ts",
      ),
    ]),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script("clean", "git clean -xdf .cache .turbo dist node_modules"),
  ],
});

export const McpServer = Catalog.target({
  kind: "server-mcp",
  placement: {
    root: "apps",
    defaultDirectory: "server-mcp",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "MCP Server",
  description:
    "A Model Context Protocol server with composable tools, prompts, resources, and agent skills",
  defaultName: "",
  requiredModules: [],
  contributions: [
    Catalog.envExample("MCP_PORT", {
      group: "MCP",
      value: "9009",
    }),
    Catalog.envExample("MCP_HOST", {
      group: "MCP",
      value: "0.0.0.0",
      commented: true,
    }),
    Catalog.envExample("MCP_ALLOWED_ORIGINS", {
      group: "MCP",
      value: "http://localhost:3000",
    }),
    Catalog.envExample("MCP_MAX_SESSIONS", {
      group: "MCP",
    }),
    Catalog.copy(
      "templates/server-mcp/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/server/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/server-mcp/src/index.ts",
      Catalog.targetPath("src/index.ts"),
      {
        conflictOnModify: true,
      },
    ),
    ...Catalog.when(Catalog.User.telemetry.metrics, [
      Catalog.copy(
        "templates/server-mcp/src/observability/McpOperationMetrics.ts",
        Catalog.targetPath("src/observability/McpOperationMetrics.ts"),
      ),
    ]),
    Catalog.copy(
      "templates/server/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("esbuild", "^0.28.2"),
    ]),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("tsx", "^4.23.15"),
    ]),
    pkg.script(
      "build",
      "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
    ),
    pkg.script(
      "dev",
      "{{stack:#if runtime=bun}}bun run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
    ),
    pkg.script(
      "dev:watch",
      "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
    ),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script("clean", "git clean -xdf .cache .turbo dist node_modules"),
    pkg.script(
      "{{stack:#if runtime=bun}}inspector{{stack:/if}}{{stack:#if runtime=node}}inspector{{stack:/if}}",
      "bun run dev & sleep 2 && npx @mcpjam/inspector@latest; kill %1",
    ),
  ],
  nextSteps: [
    "MCP Server: run `{{stack:#if runtime=deno}}deno task --filter {{stack:packageName}} dev{{stack:/if}}{{stack:#if runtime=bun}}bun dev --filter={{stack:packageName}}{{stack:/if}}{{stack:#if runtime=node}}bun dev --filter={{stack:packageName}}{{stack:/if}}` and connect an MCP client to http://localhost:9009/mcp{{stack:#if runtime=bun}}, or run `bun --filter={{stack:packageName}} run inspector` to open MCPJam Inspector{{stack:/if}}{{stack:#if runtime=node}}, or run `bun --filter={{stack:packageName}} run inspector` to open MCPJam Inspector{{stack:/if}}.",
  ],
});

export const Cli = Catalog.target({
  kind: "cli",
  placement: {
    root: "apps",
    defaultDirectory: "cli-app",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "CLI",
  description: "A command-line interface application",
  defaultName: "app",
  requiredModules: ["cli-command-hello"],
  contributions: [
    Catalog.copy("templates/cli/README.md", Catalog.targetPath("README.md"), {
      conflictOnModify: true,
    }),
    Catalog.copy(
      "templates/cli/package.json",
      Catalog.targetPath("package.json"),
    ),
    Catalog.copy(
      "templates/cli/src/index.ts",
      Catalog.targetPath("src/index.ts"),
    ),
    Catalog.copy(
      "templates/server/tsconfig.json",
      Catalog.targetPath("tsconfig.json"),
      {
        conflictOnModify: true,
      },
    ),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("esbuild", "^0.28.2"),
    ]),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("tsx", "^4.23.15"),
    ]),
    ...denoFfiScript(
      "cli-workflow-receipt",
      "build",
      "{{stack:#if runtime=bun}}bun build src/index.ts --outdir=dist --target=bun --minify{{stack:/if}}{{stack:#if runtime=node}}esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/index.js{{stack:/if}}{{stack:#if runtime=deno}}deno compile --allow-env --allow-net --allow-read --allow-write --output dist/{{stack:packageName}} src/index.ts{{stack:/if}}",
    ),
    pkg.script(
      "dev",
      "{{stack:#if runtime=bun}}bun --watch run src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --watch --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --watch --env-file=.env --allow-env --allow-net --allow-read --allow-write src/index.ts{{stack:/if}}",
    ),
    pkg.script("type-check", "tsc --noEmit"),
    pkg.script("clean", "git clean -xdf .cache .turbo dist node_modules"),
  ],
});

export const Package = Catalog.target({
  kind: "package",
  placement: {
    root: "packages",
    defaultDirectory: "library",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Shared Package",
  visibility: "internal",
  description: "A shared library package for code reuse across targets",
  defaultName: "library",
  requiredModules: [],
  contributions: packageContributions,
});

export const AiPackage = Catalog.target({
  kind: "package-ai",
  placement: {
    root: "packages",
    defaultDirectory: "ai",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Package",
  description: "Shared model setup, AI services, and toolkits",
  defaultName: "ai",
  contributions: specializedPackageContributions,
});

export const DatabasePackage = Catalog.target({
  kind: "package-db",
  placement: {
    root: "packages",
    defaultDirectory: "db",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Database Package",
  description: "Shared database providers, migrations, and repositories",
  defaultName: "db",
  contributions: specializedPackageContributions,
});

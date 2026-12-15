export const docsOrigin = "https://stack-effect.lloydrichards.dev";

export const docSections = [
  "Getting started",
  "Guides",
  "Concepts",
  "API reference",
  "CLI reference",
] as const;

export type DocPage = {
  readonly route: string;
  readonly source: string;
  readonly title: string;
  readonly navLabel?: string;
  readonly summary: string;
  readonly group: "Start here" | (typeof docSections)[number];
};

export const docPages: ReadonlyArray<DocPage> = [
  {
    route: "/use-with-coding-agents",
    source: "use-with-coding-agents.mdx",
    title: "Use Stack Effect with coding agents",
    navLabel: "Use coding agents",
    summary:
      "Discover capabilities, produce read-only Plans, and act within the user's authorization.",
    group: "Guides",
  },
  {
    route: "/use-labs-catalog",
    source: "use-labs-catalog.mdx",
    title: "Use the Labs catalog",
    summary:
      "Select Labs, run a persistent queue or Cluster counter, and update projects that use moved modules.",
    group: "Guides",
  },
  {
    route: "/scaffold-an-mcp-ui",
    source: "scaffold-an-mcp-ui.mdx",
    title: "Scaffold an MCP UI",
    summary:
      "Build a page for an MCP Apps host and connect it to a tool on your MCP server.",
    group: "Guides",
  },
  {
    route: "/connect-slack-bot",
    source: "connect-slack-bot.mdx",
    title: "Connect a chat bot to Slack",
    navLabel: "Connect a bot to Slack",
    summary:
      "Configure the generated Slack app and reply to a channel mention.",
    group: "Guides",
  },
  {
    route: "/organize-targets",
    source: "organize-targets.mdx",
    title: "Organize targets and bind dependencies",
    summary:
      "Put a server in a nested directory and connect Todo List to a named SQLite package.",
    group: "Guides",
  },
  {
    route: "/document-http-api",
    source: "document-http-api.mdx",
    title: "Document your HTTP API",
    summary:
      "Add an OpenAPI document and a Scalar reference to an HTTP server.",
    group: "Guides",
  },
  {
    route: "/local-telemetry",
    source: "local-telemetry.mdx",
    title: "Inspect local telemetry",
    summary:
      "Trace a rate-limited request through Grafana metrics, traces, and logs.",
    group: "Guides",
  },
  {
    route: "/alchemy",
    source: "alchemy.mdx",
    title: "Deploy with Alchemy",
    summary:
      "Select Cloudflare deployment modules and compose resources in TypeScript.",
    group: "Guides",
  },
  {
    route: "/publish-library",
    source: "publish-library.mdx",
    title: "Create a publishable library",
    summary:
      "Build and pack an ESM library with TypeScript declarations under packages/.",
    group: "Guides",
  },
  {
    route: "/author/modules",
    source: "author/modules.mdx",
    title: "Work with catalog modules",
    navLabel: "Work with modules",
    summary:
      "Add a preset, bind roles, and migrate existing definition groups.",
    group: "Guides",
  },
  {
    route: "/",
    source: "index.mdx",
    title: "Stack Effect",
    summary:
      "Create and extend full-stack TypeScript repositories built with Effect.",
    group: "Start here",
  },
  {
    route: "/docs",
    source: "docs.mdx",
    title: "Stack Effect overview",
    navLabel: "Overview",
    summary: "Choose a starting point for creating or extending a project.",
    group: "Getting started",
  },
  {
    route: "/getting-started",
    source: "getting-started.mdx",
    title: "Build your first Stack Effect project",
    navLabel: "Build your first project",
    summary:
      "Create a workspace and connect a React client to an Effect HTTP API.",
    group: "Getting started",
  },
  {
    route: "/author",
    source: "author.mdx",
    title: "Catalog authoring overview",
    navLabel: "Overview",
    summary: "Write and publish catalog entries with @stack-effect/author.",
    group: "Getting started",
  },
  {
    route: "/author/publish",
    source: "author/publish.mdx",
    title: "Publish your own catalog",
    navLabel: "Publish your first catalog",
    summary:
      "Build Greeting and preview the generated files on Bun, Node, and Deno.",
    group: "Getting started",
  },
  {
    route: "/how-it-works",
    source: "how-it-works.mdx",
    title: "How Stack Effect changes your repository",
    navLabel: "How changes are applied",
    summary: "Understand Selection, Blueprint, Plan, Apply, and Finalize.",
    group: "Concepts",
  },
  {
    route: "/catalog-registry",
    source: "catalog-registry.mdx",
    title: "Catalog updates and sources",
    summary:
      "Source selection, current definitions, compatible caches, and configuration.",
    group: "Concepts",
  },
  {
    route: "/author/build-contract",
    source: "author/build-contract.mdx",
    title: "Catalog build contract",
    navLabel: "How catalog builds work",
    summary:
      "How registration, templates, runtime settings, and validation work.",
    group: "Concepts",
  },
  {
    route: "/author/api/define",
    source: "author/api/define.mdx",
    title: "Define",
    summary: "Declare and register targets, modules, and dependencies.",
    group: "API reference",
  },
  {
    route: "/author/api/template",
    source: "author/api/template.mdx",
    title: "Template",
    summary: "Generate files, copy templates, and edit manifests.",
    group: "API reference",
  },
  {
    route: "/author/api/build",
    source: "author/api/build.mdx",
    title: "Build",
    summary: "Run catalog entries and inspect build issues and provenance.",
    group: "API reference",
  },
  {
    route: "/author/api/official",
    source: "author/api/official.mdx",
    title: "Official",
    summary: "Select and load the Official catalog for linked references.",
    group: "API reference",
  },
  ...(
    [
      ["", "index", "CLI overview", "Commands and global options."],
      [
        "/schema",
        "schema",
        "stack-effect schema",
        "Discover the loaded catalog and Plan input JSON Schema.",
      ],
      [
        "/plan",
        "plan",
        "stack-effect plan",
        "Read a Selection and return structured read-only Plans.",
      ],
      [
        "/init",
        "init",
        "stack-effect init",
        "Initialize a workspace with explicit non-interactive options.",
      ],
      [
        "/create",
        "create",
        "stack-effect create",
        "Create a project from explicit targets and modules.",
      ],
      [
        "/add",
        "add",
        "stack-effect add",
        "Add capabilities to an existing project and preview changes.",
      ],
      [
        "/graph",
        "graph",
        "stack-effect graph",
        "Inspect target and module dependencies.",
      ],
      [
        "/catalog",
        "catalog",
        "stack-effect catalog",
        "Inspect and work with catalogs.",
      ],
      [
        "/skill",
        "skill",
        "stack-effect skill",
        "Print or install the bundled skill for coding agents.",
      ],
    ] as const
  ).map(([suffix, source, title, summary]) => ({
    route: `/reference/cli${suffix}`,
    source: `reference/cli/${source}.mdx`,
    title,
    navLabel: suffix ? source : title,
    summary,
    group: "CLI reference" as const,
  })),
];

export const docMarkdownPath = (route: string) =>
  route === "/" ? "/index.md" : `${route}.md`;

export const normalizePath = (pathname: string) =>
  pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;

export const findDocPage = (pathname: string) => {
  const route = normalizePath(pathname);

  return docPages.find((page) => page.route === route);
};

import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

export const mcpServer = Official.target("server-mcp").named("");

const renderer = "mcp-ui-renderer";

const nextSteps = [
  "MCP UI: select a view module such as Cluster Counter Form or register a tool that links to your app. {{stack:#if monorepo}}Run `{{stack:runCommand}} dev` from the workspace root. {{stack:/if}}To start the MCP server on its own, build `{{stack:targetPath}}` first. Connect an MCP Apps host to `/mcp`.",
];

const devTasks = [
  ...Catalog.when(Catalog.User.monorepo.is("turbo"), [
    Catalog.copy(
      "templates/mcp-app-dev/turbo.json",
      Catalog.targetPath("turbo.json"),
      { conflictOnModify: true },
    ),
  ]),
  ...Catalog.when(Catalog.User.monorepo.is("nx"), [
    Catalog.copy(
      "templates/mcp-app-dev/project.json",
      Catalog.targetPath("project.json"),
      { conflictOnModify: true },
    ),
  ]),
];

export const McpUi = Catalog.target({
  kind: "mcp-ui",
  title: "MCP UI",
  description: "A page that an MCP host renders beside tool calls",
  defaultName: "",
  placement: { root: "apps", defaultDirectory: "mcp-ui" },
  supportedRuntimes: ["bun", "node"],
  requiredModules: ["mcp-ui-connect"],
});

// Each connected UI contributes a page to its MCP server.
const views = Catalog.requiresTarget(McpUi.named(""), {
  role: "view",
  fromModule: "mcp-ui-connect",
  cardinality: "many",
});

const litEffectApis = workspaceEffectApis(
  "mcp-ui-lit",
  "MCP Lit Effect APIs",
  ["effect/reactivity/AtomRegistry"],
  Official.target("workspace"),
);

const LitEffectApis = Catalog.module(litEffectApis.id, litEffectApis.options);

const McpApps = Catalog.module("server-mcp-apps", {
  title: "MCP Apps Extension",
  description: "Enable the MCP Apps extension and link tools to hosted UI",
  supportedRuntimes: ["bun", "node"],
  on: [Official.target("server-mcp")],
  contributions: [
    Catalog.copy(
      "templates/server-mcp-apps/src/apps/McpApp.ts",
      Catalog.targetPath("src/apps/McpApp.ts"),
    ),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "main",
      functionName: "McpServer.layerHttp",
      field: "extensions",
      value: "McpAppExtensions",
      import: {
        moduleSpecifier: "./apps/McpApp",
        namedImports: ["McpAppExtensions"],
      },
    },
  ],
});

export const AppView = Catalog.module("server-mcp-app-view", {
  title: "MCP App Page",
  description: "Serve the connected UI target's built page",
  visibility: "internal",
  supportedRuntimes: ["bun", "node"],
  on: [Official.target("server-mcp")],
  dependencies: [Catalog.requiresModule(McpApps), views],
  contributions: [
    ...devTasks,
    Catalog.copy(
      "templates/server-mcp-app-view/src/apps/AppView.ts",
      Catalog.targetPath("src/apps/AppView.ts"),
    ),
    ...Catalog.forEach(views, (view) => [
      pkg.dependency(view.packageName, Catalog.workspaceDependency),
      {
        _tag: "ts-call-arg",
        path: Catalog.targetPath("src/index.ts"),
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: `appView("${view.packageName.toString()}")`,
        import: {
          moduleSpecifier: "./apps/AppView",
          namedImports: ["appView"],
        },
      },
    ]),
  ],
});

export const ConnectMcpServer = Catalog.module("mcp-ui-connect", {
  title: "MCP Server Connection",
  description: "Connect a rendered UI target to an MCP server",
  visibility: "internal",
  on: [McpUi],
  dependencies: [
    { _tag: "required-capability", target: "self", capability: renderer },
    Catalog.requiresModule(AppView, {
      on: mcpServer,
      role: "server",
    }),
  ],
  contributions: devTasks,
});

export const ReactRenderer = Catalog.module("mcp-ui-react", {
  title: "React",
  description: "Build an MCP app page with React and Effect Atoms",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  provides: [renderer],
  contributions: [
    "package.json",
    "components.json",
    "tsconfig.json",
    "vite.config.ts",
    "mcp-app.html",
    "src/index.css",
    "src/main.tsx",
    "src/app.tsx",
    "src/lib/atom.ts",
    "src/mcp-app/host.ts",
  ].map((file) =>
    Catalog.copy(`templates/mcp-ui-react/${file}`, Catalog.targetPath(file)),
  ),
  scripts: [
    {
      label: "Install shadcn MCP UI components",
      command: "bunx shadcn@latest add button card input --yes --overwrite",
    },
  ],
  nextSteps,
});

export const LitRenderer = Catalog.module("mcp-ui-lit", {
  title: "Lit",
  description: "Build an MCP app page with Lit web components and Effect Atoms",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  provides: [renderer],
  dependencies: [litEffectApis.dependency],
  contributions: [
    ...[
      "package.json",
      "tsconfig.json",
      "vite.config.ts",
      "mcp-app.html",
      "src/main.ts",
      "src/app.ts",
      "src/lib/atom-controller.ts",
    ].map((file) =>
      Catalog.copy(`templates/mcp-ui-lit/${file}`, Catalog.targetPath(file)),
    ),
    // The host seam, atoms, and theme are framework-neutral, so Lit shares React's.
    ...["src/index.css", "src/lib/atom.ts", "src/mcp-app/host.ts"].map((file) =>
      Catalog.copy(`templates/mcp-ui-react/${file}`, Catalog.targetPath(file)),
    ),
  ],
  nextSteps,
});

export const FoldkitRenderer = Catalog.module("mcp-ui-foldkit", {
  title: "Foldkit",
  description: "Build an MCP app page with Foldkit",
  supportedRuntimes: ["bun", "node"],
  on: [McpUi],
  provides: [renderer],
  contributions: [
    ...[
      "package.json",
      "tsconfig.json",
      "vite.config.ts",
      "mcp-app.html",
      "src/entry.ts",
      "src/main.ts",
      "src/mcp-app/host-resource.ts",
    ].map((file) =>
      Catalog.copy(
        `templates/mcp-ui-foldkit/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    // The host theme and the ext-apps seam are framework-agnostic, and a
    // target has one renderer, so Foldkit shares the React templates.
    ...["src/index.css", "src/mcp-app/host.ts"].map((file) =>
      Catalog.copy(`templates/mcp-ui-react/${file}`, Catalog.targetPath(file)),
    ),
  ],
  nextSteps,
});

export const mcpApp = Effect.gen(function* () {
  yield* LitEffectApis;
  yield* McpApps;
  yield* AppView;
  yield* ConnectMcpServer;
  yield* ReactRenderer;
  yield* LitRenderer;
  yield* FoldkitRenderer;
});

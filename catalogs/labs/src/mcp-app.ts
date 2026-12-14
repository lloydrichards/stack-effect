import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules, defineTargets } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("../templates/", import.meta.url));

export const mcpServer = { kind: "server-mcp", name: "" };
const mcpUi = { kind: "mcp-ui", name: "" };
const renderer = "mcp-ui-renderer";

const nextSteps = [
  "MCP UI: select a view module such as Cluster Counter Form or register a tool that links to your app. {{stack:#if monorepo}}Run `{{stack:runCommand}} dev` from the workspace root. {{stack:/if}}To start the MCP server on its own, build `{{stack:targetPath}}` first. Connect an MCP Apps host to `/mcp`.",
];

const viewPackage = "{{stack:dependencyPackage=server-mcp-app-view/view}}";

const devTasks = [
  {
    _tag: "file",
    path: "{{stack:#if monorepo=turbo}}{{stack:targetPath}}/turbo.json{{stack:/if}}",
    contents: template("./mcp-app-dev/turbo.json"),
    conflictOnModify: true,
  },
  {
    _tag: "file",
    path: "{{stack:#if monorepo=nx}}{{stack:targetPath}}/project.json{{stack:/if}}",
    contents: template("./mcp-app-dev/project.json"),
    conflictOnModify: true,
  },
] as const;

export const mcpUiTarget = defineTargets(import.meta.url, [
  {
    kind: mcpUi.kind,
    title: "MCP UI",
    description: "A page that an MCP host renders beside tool calls",
    defaultName: mcpUi.name,
    placement: { root: "apps", defaultDirectory: "mcp-ui" },
    supportedRuntimes: ["bun", "node"],
    requiredModules: ["mcp-ui-connect"],
    contributions: [],
  },
]);

const litEffectApis = workspaceEffectApis("mcp-ui-lit", "MCP Lit Effect APIs", [
  "effect/reactivity/AtomRegistry",
]);

export const mcpApp = defineModules(import.meta.url, [
  litEffectApis.module,
  {
    id: "server-mcp-apps",
    title: "MCP Apps Extension",
    description: "Enable the MCP Apps extension and link tools to hosted UI",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "server-mcp" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/apps/McpApp.ts",
        contents: template("./server-mcp-apps/src/apps/McpApp.ts"),
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/index.ts",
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
  },
  {
    id: "server-mcp-app-view",
    title: "MCP App Page",
    description: "Serve the connected UI target's built page",
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: mcpServer.kind }],
    dependencies: [
      { _tag: "required-module", target: "self", moduleId: "server-mcp-apps" },
      // Every MCP UI connected to this server gets its own page here.
      {
        _tag: "required-target",
        identity: mcpUi,
        role: "view",
        fromModule: "mcp-ui-connect",
        cardinality: "many",
      },
    ],
    contributions: [
      ...devTasks,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/apps/AppView.ts",
        contents: template("./server-mcp-app-view/src/apps/AppView.ts"),
      },
      {
        _tag: "pkg-json-entry",
        forEach: "view",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: viewPackage,
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        forEach: "view",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: `appView("${viewPackage}")`,
        import: {
          moduleSpecifier: "./apps/AppView",
          namedImports: ["appView"],
        },
      },
    ],
  },
  {
    id: "mcp-ui-connect",
    title: "MCP Server Connection",
    description: "Connect a rendered UI target to an MCP server",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: mcpUi.kind }],
    dependencies: [
      { _tag: "required-capability", target: "self", capability: renderer },
      {
        _tag: "required-module",
        target: mcpServer,
        role: "server",
        moduleId: "server-mcp-app-view",
      },
    ],
    contributions: devTasks,
  },
  {
    id: "mcp-ui-react",
    title: "React",
    description: "Build an MCP app page with React and Effect Atoms",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: mcpUi.kind }],
    provides: [renderer],
    dependencies: [],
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
    ].map((file) => ({
      _tag: "file",
      path: `{{stack:targetPath}}/${file}`,
      contents: template(`./mcp-ui-react/${file}`),
    })),
    scripts: [
      {
        label: "Install shadcn MCP UI components",
        command: "bunx shadcn@latest add button card input --yes --overwrite",
      },
    ],
    nextSteps,
  },
  {
    id: "mcp-ui-lit",
    title: "Lit",
    description:
      "Build an MCP app page with Lit web components and Effect Atoms",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: mcpUi.kind }],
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
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./mcp-ui-lit/${file}`),
      })),
      // The host seam, atoms, and theme are framework-neutral, so Lit shares React's.
      ...["src/index.css", "src/lib/atom.ts", "src/mcp-app/host.ts"].map(
        (file) => ({
          _tag: "file" as const,
          path: `{{stack:targetPath}}/${file}`,
          contents: template(`./mcp-ui-react/${file}`),
        }),
      ),
    ],
    nextSteps,
  },
  {
    id: "mcp-ui-foldkit",
    title: "Foldkit",
    description: "Build an MCP app page with Foldkit",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: mcpUi.kind }],
    provides: [renderer],
    dependencies: [],
    contributions: [
      ...[
        "package.json",
        "tsconfig.json",
        "vite.config.ts",
        "mcp-app.html",
        "src/entry.ts",
        "src/main.ts",
        "src/mcp-app/host-resource.ts",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./mcp-ui-foldkit/${file}`),
      })),
      // The host theme and the ext-apps seam are framework-agnostic, and a
      // target has one renderer, so Foldkit shares the React templates.
      ...["src/index.css", "src/mcp-app/host.ts"].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./mcp-ui-react/${file}`),
      })),
    ],
    nextSteps,
  },
]);

import { defineModules } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";

const template = templates(new URL("../templates/", import.meta.url));

// MCP Apps run in the one MCP server. Each UI framework gets a fixed view
// target so the server can name its package and serve the built page.
export const mcpServer = { kind: "server-mcp", name: "" };
export const reactView = { kind: "client-react", name: "mcp-app" };

export const mcpApp = defineModules(import.meta.url, [
  {
    id: "server-mcp-apps",
    title: "MCP Apps",
    description:
      "Declare the MCP Apps extension and link tools to an interactive page",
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
    id: "server-mcp-app-view-react",
    title: "React MCP App Page",
    description: "Serve the React view target's page as the app resource",
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "server-mcp" }],
    dependencies: [
      { _tag: "required-module", target: "self", moduleId: "server-mcp-apps" },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/apps/ReactView.ts",
        contents: template("./server-mcp-app-view-react/src/apps/ReactView.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "client-react-mcp-app",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "ReactView",
        import: {
          moduleSpecifier: "./apps/ReactView",
          namedImports: ["ReactView"],
        },
      },
    ],
  },
  {
    id: "client-react-mcp-app",
    title: "MCP App View",
    description:
      "Build this React client as a single-file page that MCP hosts render beside tool calls",
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "identity", identity: reactView }],
    dependencies: [
      {
        _tag: "required-module",
        target: mcpServer,
        moduleId: "server-mcp-app-view-react",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/mcp-app.html",
        contents: template("./client-react-mcp-app/mcp-app.html"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vite.mcp-app.ts",
        contents: template("./client-react-mcp-app/vite.mcp-app.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/mcp-app/host.ts",
        contents: template("./mcp-app-client/src/mcp-app/host.ts"),
      },
      ...(["main.tsx", "atoms.ts", "shell.tsx", "tool-view.tsx"] as const).map(
        (file) => ({
          _tag: "file" as const,
          path: `{{stack:targetPath}}/src/mcp-app/${file}`,
          contents: template(`./client-react-mcp-app/src/mcp-app/${file}`),
        }),
      ),
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/vite.config.ts",
        targetVariable: "plugins",
        functionName: "Array.of",
        argument: "mcpApp()",
        import: {
          moduleSpecifier: "./vite.mcp-app",
          namedImports: ["mcpApp"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/lib/atom.ts",
        targetVariable: "RuntimeLayer",
        functionName: "Layer.mergeAll",
        argument: "McpAppHost.layer",
        import: {
          moduleSpecifier: "../mcp-app/host",
          namedImports: ["McpAppHost"],
        },
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./mcp-app.html",
        value: "./dist/mcp-app.html",
      },
      ...(
        [
          ["@modelcontextprotocol/ext-apps", "^2.1.0"],
          ["@modelcontextprotocol/client", "^2.4.0"],
          ["@modelcontextprotocol/core", "^2.4.0"],
          ["zod", "^4.2.0"],
        ] as const
      ).map(([name, value]) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies" as const,
        name,
        value,
      })),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "vite-plugin-singlefile",
        value: "^2.3.4",
      },
    ],
    nextSteps: [
      "MCP App: run `{{stack:runCommand}} build --watch` in `{{stack:targetPath}}` and start the MCP server. Add a view with a module that renders inside `<ToolView>` in `{{stack:targetPath}}/src/mcp-app/shell.tsx`, then connect a host that supports MCP Apps to `/mcp`.",
    ],
  },
]);

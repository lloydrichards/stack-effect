import type { PluginOption } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// MCP hosts render one self-contained HTML document in a sandboxed iframe, so
// the build starts from `mcp-app.html` and inlines every script and stylesheet.
export const mcpApp = (): PluginOption => [
  {
    name: "mcp-app-entry",
    config: () => ({ build: { rolldownOptions: { input: "mcp-app.html" } } }),
  },
  viteSingleFile(),
];

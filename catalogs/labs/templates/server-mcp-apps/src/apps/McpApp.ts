import { Effect } from "effect";
import { McpServer } from "effect/ai";

// MCP Apps: https://github.com/modelcontextprotocol/ext-apps
// Hosts only render `ui://` resources from servers that declare this extension.
export const McpAppExtensions = { "io.modelcontextprotocol/ui": {} };

const MIME_TYPE = "text/html;profile=mcp-app";

// One view module serves one single-file page. The page chooses what to render
// from the tool the host shows it for, so every app tool links to this URI.
export const McpAppUri = "ui://stack-effect/app";

/** Links a tool to the app page. Use with `.annotate(Tool.Meta, renderedByApp)`. */
export const renderedByApp = { ui: { resourceUri: McpAppUri } };

/** Hides a tool from the model so only the app page can call it. */
export const appOnly = {
  ui: { resourceUri: McpAppUri, visibility: ["app"] },
};

/** Origins the page may reach. The host's default CSP blocks all network access. */
export type McpAppCsp = {
  readonly connectDomains?: ReadonlyArray<string>;
  readonly resourceDomains?: ReadonlyArray<string>;
};

/** Registers the built page as the `ui://` resource that app tools render with. */
export const resource = <E>(options: {
  readonly name: string;
  readonly description: string;
  readonly html: Effect.Effect<string, E>;
  readonly csp?: McpAppCsp;
}) =>
  McpServer.resource({
    uri: McpAppUri,
    name: options.name,
    description: options.description,
    mimeType: MIME_TYPE,
    // The spec reads `_meta.ui` from each content item, so it rides with the HTML.
    content: Effect.map(options.html, (text) => ({
      contents: [
        {
          uri: McpAppUri,
          mimeType: MIME_TYPE,
          text,
          _meta: { ui: { csp: options.csp ?? {}, prefersBorder: true } },
        },
      ],
    })),
  });

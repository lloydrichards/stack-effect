import { Effect } from "effect";
import { McpSchema, McpServer } from "effect/ai";

// MCP Apps: https://github.com/modelcontextprotocol/ext-apps
// Hosts only render `ui://` resources from servers that declare this extension.
export const McpAppExtensions = { "io.modelcontextprotocol/ui": {} };

const MIME_TYPE = "text/html;profile=mcp-app";

// Each connected UI package serves one single-file page. The page chooses what
// to render from the tool the host shows it for.
/** The `ui://` address of the page built by a UI package. */
export const appUri = (page: string) => `ui://stack-effect/${page}`;

/** Links a tool to a page. Use with `.annotate(Tool.Meta, renderedBy(page))`. */
export const renderedBy = (page: string) => ({
  ui: { resourceUri: appUri(page) },
});

/**
 * Hides a tool from the model and renders its calls with `page`. Hosts still let
 * any app page from this server connection call it, not only `page`.
 */
export const appOnly = (page: string) => ({
  ui: { resourceUri: appUri(page), visibility: ["app"] },
});

/** Origins the page may reach. The host's default CSP blocks all network access. */
export type McpAppCsp = {
  readonly connectDomains?: ReadonlyArray<string>;
  readonly resourceDomains?: ReadonlyArray<string>;
};

/** Registers a UI package's built page as the `ui://` resource its tools render with. */
export const resource = <E>(options: {
  readonly page: string;
  readonly name: string;
  readonly description: string;
  readonly html: Effect.Effect<string, E>;
  readonly csp?: McpAppCsp;
}) =>
  McpServer.resource({
    uri: appUri(options.page),
    name: options.name,
    description: options.description,
    mimeType: MIME_TYPE,
    // The spec reads `_meta.ui` from each content item, so it rides with the HTML.
    content: Effect.map(options.html, (text) =>
      McpSchema.ReadResourceResult.make({
        contents: [
          {
            uri: appUri(options.page),
            mimeType: MIME_TYPE,
            text,
            _meta: { ui: { csp: options.csp ?? {}, prefersBorder: true } },
          },
        ],
      }),
    ),
  });

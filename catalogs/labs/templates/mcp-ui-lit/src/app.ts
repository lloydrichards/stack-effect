import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { html, LitElement, type TemplateResult } from "lit";
import { toolCallAtom } from "./lib/atom";
import { AtomController } from "./lib/atom-controller";

// View modules add their template as an argument.
const views = Array.of<TemplateResult>();

class McpApp extends LitElement {
  readonly #call = new AtomController(this, toolCallAtom);

  // Light DOM, so the page's Tailwind styles reach every view.
  protected override createRenderRoot() {
    return this;
  }

  protected override render() {
    return html`
      <main class="flex flex-col gap-4 bg-background p-4 text-foreground">
        ${AsyncResult.builder(this.#call.value)
          .onSuccess((current) =>
            !Option.exists(
              current,
              ({ name, result }) => Option.isSome(name) || Option.isSome(result),
            )
              ? html`<p class="text-muted-foreground text-sm">
                  Waiting for the host to call a tool.
                </p>`
              : null,
          )
          .onFailure(
            () =>
              html`<p class="text-destructive text-sm">
                Open this page from an MCP host that supports MCP Apps.
              </p>`,
          )
          .onInitial(
            () =>
              html`<p class="text-muted-foreground text-sm">
                Connecting to the host.
              </p>`,
          )
          .orNull()}
        ${views}
      </main>
    `;
  }
}

customElements.define("mcp-app", McpApp);

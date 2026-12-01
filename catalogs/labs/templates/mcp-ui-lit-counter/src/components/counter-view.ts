import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { Option } from "effect";
import { html, LitElement, nothing } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { toolCallAtom } from "../lib/atom";
import { AtomController } from "../lib/atom-controller";
import { toolView } from "../mcp-app/tool-view";
import "./counter-form";

class CounterView extends LitElement {
  readonly #call = new AtomController(this, toolCallAtom);

  protected override createRenderRoot() {
    return this;
  }

  protected override render() {
    return Option.match(toolView(this.#call.value, IncrementCounter), {
      onNone: () => nothing,
      // A new result from the host starts the form from that counter.
      onSome: (result) =>
        keyed(
          Option.match(result, {
            onNone: () => "empty",
            onSome: ({ id, count }) => `${id}:${count}`,
          }),
          html`<mcp-counter-form
            .initial=${Option.getOrUndefined(result)}
          ></mcp-counter-form>`,
        ),
    });
  }
}

customElements.define("mcp-counter-view", CounterView);

export const counterView = html`<mcp-counter-view></mcp-counter-view>`;

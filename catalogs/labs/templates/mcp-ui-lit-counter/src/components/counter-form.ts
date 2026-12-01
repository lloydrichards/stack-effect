// @effect-diagnostics unstableApiUsage:off Lit has no Atom bindings, so it uses the registry directly.
import type { CounterHistory, CounterState } from "@repo/domain/Counter";
import { Cause, Effect, Exit, Option } from "effect";
import { AsyncResult, AtomRegistry } from "effect/reactivity";
import { html, LitElement } from "lit";
import { AtomController, registry } from "../lib/atom-controller";
import { incrementCounterAtom } from "../lib/atoms/counter-atom";
import { counterError } from "../lib/counter-client";
import {
  loadCounters,
  saveCounter,
  upsertCounter,
} from "../lib/counter-history";

class CounterForm extends LitElement {
  static override properties = {
    id: { state: true },
    result: { state: true },
    error: { state: true },
    counters: { state: true },
  };

  /** A counter the caller already has, such as an MCP tool result. */
  initial: CounterState | undefined = undefined;
  declare id: string;
  declare result: CounterState | undefined;
  declare error: string;
  declare counters: CounterHistory;
  readonly #increment = new AtomController(this, incrementCounterAtom);

  protected override createRenderRoot() {
    return this;
  }

  protected override willUpdate() {
    if (this.hasUpdated) return;
    this.id = this.initial?.id ?? "";
    this.result = this.initial;
    this.error = "";
    this.counters =
      this.initial === undefined
        ? loadCounters()
        : upsertCounter(loadCounters(), this.initial);
  }

  #submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (AsyncResult.isWaiting(this.#increment.value) || this.id === "") return;

    this.error = "";
    registry.set(incrementCounterAtom, this.id);
    void Effect.runPromiseExit(
      AtomRegistry.getResult(registry, incrementCounterAtom, {
        suspendOnWaiting: true,
      }),
    ).then(
      Exit.match({
        onSuccess: (counter) => {
          saveCounter(counter);
          this.counters = upsertCounter(this.counters, counter);
          this.result = counter;
        },
        onFailure: (cause) => {
          this.result = undefined;
          this.error = counterError(
            Cause.findErrorOption(cause).pipe(
              Option.getOrElse(() => ({ _tag: "Defect" })),
            ),
          );
        },
      }),
    );
  };

  protected override render() {
    const pending = AsyncResult.isWaiting(this.#increment.value);
    return html`
      <section
        class="flex max-h-[32rem] min-h-0 flex-col gap-6 overflow-auto rounded-xl border border-border bg-card py-6 text-card-foreground shadow-sm"
        tabindex="0"
        aria-label="Cluster counter"
      >
        <h2 class="px-6 font-heading font-semibold leading-none">
          Cluster counter
        </h2>

        <div class="shrink-0 px-6">
          <form class="flex shrink-0 flex-col gap-3" @submit=${this.#submit}>
            <label for="counter-id">Counter ID</label>
            <input
              id="counter-id"
              class="h-9 w-full rounded-md border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              .value=${this.id}
              @input=${(event: Event) => {
                if (event.target instanceof HTMLInputElement) {
                  this.id = event.target.value;
                }
              }}
              required
            />
            <button
              type="submit"
              class="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
              ?disabled=${pending || this.id === ""}
            >
              Increment counter
            </button>
          </form>

          <p class="mt-4 shrink-0 break-all" role="status">
            ${pending
              ? "Incrementing…"
              : this.error ||
                (this.result ? `${this.result.id}: ${this.result.count}` : "")}
          </p>

          <h3 class="mt-6 shrink-0 font-medium">Counter history</h3>
          <p class="mb-2 shrink-0 text-sm text-muted-foreground">
            Last values seen by this browser. A counter can change on the
            server.
          </p>
          ${this.counters.length === 0
            ? html`<p class="text-sm">No counters yet.</p>`
            : html`<table aria-label="Counter history" class="w-full text-sm">
                <thead>
                  <tr>
                    <th scope="col" class="text-left">Counter ID</th>
                    <th scope="col" class="text-right">Last value</th>
                  </tr>
                </thead>
                <tbody>
                  ${this.counters.map(
                    (counter) =>
                      html`<tr class="border-t border-border">
                        <th
                          scope="row"
                          class="break-all py-2 pr-4 text-left font-medium"
                        >
                          ${counter.id}
                        </th>
                        <td class="py-2 text-right tabular-nums">
                          ${counter.count}
                        </td>
                      </tr>`,
                  )}
                </tbody>
              </table>`}
        </div>
      </section>
    `;
  }
}

customElements.define("mcp-counter-form", CounterForm);

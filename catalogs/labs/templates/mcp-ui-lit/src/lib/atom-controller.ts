// @effect-diagnostics unstableApiUsage:off Lit has no Atom bindings, so it uses the registry directly.
import { type Atom, AtomRegistry } from "effect/reactivity";
import type { ReactiveController, ReactiveControllerHost } from "lit";

export const registry = AtomRegistry.make();

/** Keeps `atom` mounted while the host is connected and re-renders the host when it changes. */
export class AtomController<A> implements ReactiveController {
  readonly #host: ReactiveControllerHost;
  readonly #atom: Atom.Atom<A>;
  #unsubscribe: (() => void) | undefined;

  constructor(host: ReactiveControllerHost, atom: Atom.Atom<A>) {
    this.#host = host;
    this.#atom = atom;
    host.addController(this);
  }

  get value(): A {
    return registry.get(this.#atom);
  }

  hostConnected() {
    this.#unsubscribe = registry.subscribe(this.#atom, () =>
      this.#host.requestUpdate(),
    );
  }

  hostDisconnected() {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
  }
}

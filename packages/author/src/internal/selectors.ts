import { Array as Arr, Equivalence, Predicate } from "effect";
import type { ModuleInput, ModuleSelector, Selector } from "../Define";
import { brand, supportedOnInput } from "./contract";

/** @internal */
export const local = Symbol.for("@stack-effect/author/local");

/** @internal */
export const sourceCatalog = Symbol.for("@stack-effect/author/source-catalog");

type Origin = { [local]: symbol } | { [sourceCatalog]: "official" };

/** @internal */
export const targetRef = (kind: string, origin: Origin) => ({
  ...origin,
  [brand]: "target-ref" as const,
  kind,
  named: (name: string) => ({
    ...origin,
    [brand]: "exact-target" as const,
    kind,
    name,
  }),
});

/** @internal */
export const isOfficial = (selector: Selector | ModuleSelector) =>
  !Predicate.isString(selector) &&
  sourceCatalog in selector &&
  selector[sourceCatalog] === "official";

/** @internal */
export const targetKind = (selector: Selector) =>
  Predicate.isString(selector) ? selector : selector.kind;

const targetName = (selector: Selector) =>
  !Predicate.isString(selector) && "name" in selector
    ? selector.name
    : undefined;

// After reference validation each kind belongs to exactly one catalog.
const sameTarget = Equivalence.make<Selector>(
  (a, b) => targetKind(a) === targetKind(b) && targetName(a) === targetName(b),
);

/** @internal */
export const supportedOn = (
  selectors: ReadonlyArray<Selector>,
): ModuleInput["supportedOn"] =>
  Arr.dedupeWith(selectors, sameTarget).map((selector) =>
    !Predicate.isString(selector) && "name" in selector
      ? supportedOnInput.identity({
          identity: { kind: selector.kind, name: selector.name },
        })
      : supportedOnInput.kind({ kind: targetKind(selector) }),
  );

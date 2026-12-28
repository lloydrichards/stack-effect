import type { ContributionCondition } from "@repo/domain/Catalog";
import { parseTemplate } from "@repo/domain/Plan";
import { Effect, Predicate } from "effect";
import type { ContributionInput } from "../Define";
import type { Condition, RuntimeName, Setting, TemplateRef } from "../Template";
import { brand } from "./contract";

/** @internal */
export const clause = Symbol.for("@stack-effect/author/condition");

/** @internal */
export type Clause = {
  readonly field: ContributionCondition;
  readonly equals?: string;
};

/** @internal */
export const setting = <T extends string>(
  field: ContributionCondition,
): Setting<T> => ({
  [brand]: "project-text",
  toString: () => `{{stack:${field}}}`,
  is: (equals) => ({ [brand]: "condition", [clause]: { field, equals } }),
});

/** @internal */
export const flag = (field: ContributionCondition): Condition => ({
  [brand]: "condition",
  [clause]: { field },
});

/** @internal */
export const eligibleRuntimes = (
  supported: ReadonlyArray<RuntimeName>,
  guards: ReadonlyArray<Clause>,
) =>
  supported.filter((runtime) =>
    guards.every((g) => g.field !== "runtime" || g.equals === runtime),
  );

const keyGuard = Symbol.for("@stack-effect/author/template-key-guard");

/** @internal */
export const conditional = (text: string, comparison: string) =>
  `{{stack:#if ${comparison}}}${text}{{stack:/if}}`;

const conditionalText = (text: string, comparison: string) => {
  const result = conditional(text, comparison);

  return parseTemplate(result) === undefined
    ? Effect.fail(
        `Cannot wrap ${text} with ${comparison}: nested or invalid v1 condition`,
      )
    : Effect.succeed(result);
};

/**
 * Apply the guard after the v1 builder reads a template-backed path or manifest key.
 *
 * @internal
 */
export const resolveTemplateKey = (ref: TemplateRef, text: string) =>
  Predicate.hasProperty(ref, keyGuard) && Predicate.isString(ref[keyGuard])
    ? conditionalText(text, ref[keyGuard])
    : Effect.succeed(text);

/**
 * Lower a conjunction to the v1 whole-edit guard and conditional path or package key.
 *
 * @internal
 */
export const applyConditions = Effect.fnUntraced(function* (
  contribution: ContributionInput,
  guards: ReadonlyArray<Clause>,
  variant?: RuntimeName,
) {
  let when = contribution.when;
  let comparison = variant === undefined ? undefined : `runtime=${variant}`;

  for (const { field, equals } of guards) {
    if (equals === undefined) {
      if (when !== undefined && when !== field)
        return yield* Effect.fail(
          `v1 cannot combine ${when} and ${field} on one edit`,
        );
      when = field;
    } else {
      const expression = `${field}=${equals}`;

      if (!/^[\w-]+$/.test(equals))
        return yield* Effect.fail(`Invalid v1 condition ${expression}`);

      if (comparison !== undefined && comparison !== expression)
        return yield* Effect.fail(
          `v1 cannot combine ${comparison} and ${expression} on one edit`,
        );
      comparison = expression;
    }
  }

  const guarded = when === undefined ? contribution : { ...contribution, when };

  if (comparison === undefined) return guarded;

  if (
    !Predicate.isTagged(guarded, "file") &&
    !Predicate.isTagged(guarded, "pkg-json-entry")
  )
    return yield* Effect.fail(`${guarded._tag} cannot use ${comparison} in v1`);
  const key = Predicate.isTagged(guarded, "file") ? guarded.path : guarded.name;

  const guardedKey = Predicate.isString(key)
    ? yield* conditionalText(key, comparison)
    : { ...key, [keyGuard]: comparison };

  return Predicate.isTagged(guarded, "file")
    ? { ...guarded, path: guardedKey }
    : { ...guarded, name: guardedKey };
});

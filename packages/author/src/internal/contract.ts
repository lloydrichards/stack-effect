import { Data, Predicate } from "effect";
import type { ContributionInput, ModuleInput } from "../Define";
import type { TemplateRef } from "../Template";

// Author input still contains template references and unvalidated strings.
// The build decodes it after resolving templates so errors include the source.
/** @internal */
export const contributionInput = Data.taggedEnum<ContributionInput>();

/** @internal */
export const dependencyInput =
  Data.taggedEnum<ModuleInput["dependencies"][number]>();

/** @internal */
export const supportedOnInput =
  Data.taggedEnum<ModuleInput["supportedOn"][number]>();

/** @internal */
export const { TemplateRef: templateRef } = Data.taggedEnum<TemplateRef>();

/** @internal */
export const isTemplateRef = (value: unknown): value is TemplateRef =>
  Predicate.isTagged(value, "TemplateRef") &&
  Predicate.hasProperty(value, "url") &&
  Predicate.isString(value.url);

/** @internal */
export const brand = Symbol.for("@stack-effect/author/brand");

/** @internal */
export type Opaque<Tag extends string> = { readonly [brand]: Tag };

/** @internal */
export declare const editTypes: unique symbol;

/** @internal */
export type EditTypes<E, R> = { readonly [editTypes]: readonly [E, R] };

/** @internal */
export type ServicesOf<T> = T extends EditTypes<unknown, infer R> ? R : never;

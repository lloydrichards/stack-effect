import { Predicate } from "effect";
import type { TemplateRef } from "../Template";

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

/**
 * Catalog definitions: group targets and modules in their JSON shape and
 * record the file that authored them.
 */
import type {
  Contribution,
  ModuleDefinition,
  TargetDefinition,
} from "@repo/domain/Catalog";
import { Predicate } from "effect";
import type { TemplateRef } from "./Template";

type WithTemplates<C> = C extends unknown
  ? { readonly [K in keyof C]: string extends C[K] ? C[K] | TemplateRef : C[K] }
  : never;

/** A Contribution whose free-text fields may point at a template file. */
export type ContributionInput = WithTemplates<typeof Contribution.Encoded>;

/** A module definition in its JSON shape, with template-backed contributions. */
export type ModuleInput = Omit<
  typeof ModuleDefinition.Encoded,
  "contributions"
> & { readonly contributions: ReadonlyArray<ContributionInput> };

/** A target definition in its JSON shape, with template-backed contributions. */
export type TargetInput = Omit<
  typeof TargetDefinition.Encoded,
  "contributions"
> & { readonly contributions: ReadonlyArray<ContributionInput> };

/** Definitions declared in one source file, which errors and provenance name. */
export type DefinitionGroup<A> = {
  readonly source: string;
  readonly definitions: ReadonlyArray<A>;
};

export type CatalogInput = {
  readonly targets: ReadonlyArray<DefinitionGroup<TargetInput>>;
  readonly modules: ReadonlyArray<DefinitionGroup<ModuleInput>>;
};

type EnvExampleOptions = {
  readonly group: string;
  readonly comment?: string;
  readonly value?: string;
  readonly commented?: boolean;
};

/** Document a local configuration key. Omit the value for a commented placeholder. */
export const envExample = (
  name: string,
  commentOrOptions: string | EnvExampleOptions,
  defaultValue?: string,
) => {
  const { comment, value, group, commented } = Predicate.isString(
    commentOrOptions,
  )
    ? {
        comment: commentOrOptions,
        value: defaultValue,
        group: undefined,
        commented: undefined,
      }
    : commentOrOptions;

  const entry = {
    _tag: "env-example" as const,
    path: "{{stack:targetPath}}/.env.example",
    name,
    comment: comment ?? "",
    value: value ?? "",
    commented: commented ?? value === undefined,
  };

  return group === undefined ? entry : { ...entry, group };
};

/** Group modules under their source file; pass `import.meta.url`. */
export const defineModules = (
  source: URL | string,
  definitions: ReadonlyArray<ModuleInput>,
): DefinitionGroup<ModuleInput> => ({
  source: String(source),
  definitions,
});

/** Group targets under their source file; pass `import.meta.url`. */
export const defineTargets = (
  source: URL | string,
  definitions: ReadonlyArray<TargetInput>,
): DefinitionGroup<TargetInput> => ({
  source: String(source),
  definitions,
});

import type { CatalogIssueSubject } from "@repo/domain/Catalog";
import { Effect, Predicate } from "effect";
import type { CatalogBuildIssue } from "../Build";
import type {
  ContributionInput,
  Dependency,
  ExactTarget,
  ManyDependency,
  ModuleInput,
  ModuleSelector,
  NamedDependency,
} from "../Define";
import type { ProjectText } from "../Template";
import { brand, dependencyInput, isTemplateRef } from "./contract";

/** @internal */
export const requirement = Symbol.for("@stack-effect/author/requirement");

/** @internal */
export type Requirement = (
  | { module: ModuleSelector; on?: ExactTarget }
  | { target: ExactTarget; fromModule?: ModuleSelector; cardinality?: "many" }
) & { role?: string; reference?: string };

const sequence = Symbol.for("@stack-effect/author/package-reference-sequence");
const shared: typeof globalThis & { [sequence]?: number } = globalThis;

/** @internal */
export const referenceText = (
  field: "Package" | "ConnectionPackage" | "Identifier",
  reference: string,
): ProjectText => ({
  [brand]: "project-text",
  toString: () => `{{stack:author${field}=${reference}}}`,
});

// Interpolation eagerly converts ProjectText to a string before its owning module is known.
// Share the counter across package copies. Only the owner's v1 token is published.
/** @internal */
export const dependency = (
  spec: Requirement,
): Dependency | NamedDependency | ManyDependency => {
  const base = { [brand]: "dependency", [requirement]: spec } as const;

  if (spec.role === undefined) return base;
  const serial = (shared[sequence] ?? 0) + 1;
  shared[sequence] = serial;
  const reference = `${serial}/${encodeURIComponent(spec.role.toWellFormed())}`;

  const named = {
    ...base,
    [requirement]: { ...spec, role: spec.role, reference },
  };

  return "cardinality" in spec
    ? { ...named, cardinality: "many" }
    : { ...named, packageName: referenceText("Package", reference) };
};

/** @internal */
export const moduleId = (selector: ModuleSelector) =>
  Predicate.isString(selector) ? selector : selector.id;

/** @internal */
export const encodeDependency = (
  dep: Dependency | ModuleInput["dependencies"][number],
): ModuleInput["dependencies"][number] => {
  if (!(requirement in dep)) return dep;
  const spec = dep[requirement];
  const role = spec.role === undefined ? {} : { role: spec.role };

  if ("module" in spec)
    return dependencyInput["required-module"]({
      moduleId: moduleId(spec.module),
      target: spec.on ? { kind: spec.on.kind, name: spec.on.name } : "self",
      ...role,
    });

  const { target, fromModule, cardinality } = spec;

  const encoded = dependencyInput["required-target"]({
    identity: { kind: target.kind, name: target.name },
    ...role,
  });

  if (fromModule === undefined) return encoded;
  const incoming = { ...encoded, fromModule: moduleId(fromModule) };

  return cardinality === undefined ? incoming : { ...incoming, cardinality };
};

/** @internal */
export const packageRoles = (
  dependencies: ReadonlyArray<Dependency | ModuleInput["dependencies"][number]>,
) =>
  new Map(
    dependencies.flatMap((dep) => {
      if (!(requirement in dep)) return [];
      const { reference, role } = dep[requirement];

      return reference !== undefined && role !== undefined
        ? [[reference, role] as const]
        : [];
    }),
  );

type FieldValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<FieldValue>
  | { readonly [key: string]: FieldValue };

const isFieldArray: (value: FieldValue) => value is ReadonlyArray<FieldValue> =
  Array.isArray;

/** @internal */
export const bindReferences = (
  contribution: ContributionInput,
  owner: CatalogIssueSubject,
  roles: ReadonlyMap<string, string>,
  repetition?: ManyDependency,
): Effect.Effect<
  ContributionInput,
  Pick<CatalogBuildIssue, "code" | "message">
> => {
  let error: Pick<CatalogBuildIssue, "code" | "message"> | undefined;

  const replace = (text: string) =>
    text.replace(
      /\{\{stack:author(Package|ConnectionPackage|Identifier)=(\d+\/([^{}]*))\}\}/g,
      (marker: string, field: string, reference: string, label: string) => {
        const role = roles.get(reference);

        if (!Predicate.isTagged(owner, "module") || role === undefined) {
          error = {
            code: "missing-reference",
            message: `Uses undeclared dependency role "${label}"`,
          };

          return marker;
        }

        if (
          field !== "Package" &&
          repetition?.[requirement].reference !== reference
        ) {
          error = {
            code: "unsupported-capability",
            message: `The connection reference for "${role}" requires its own Catalog.forEach`,
          };

          return marker;
        }

        if (field === "Identifier") return "{{stack:connectionIdentifier}}";

        if (
          !/^[a-z0-9-]+$/.test(owner.id) ||
          !/^[a-z0-9][a-z0-9-]*$/.test(role)
        ) {
          error = {
            code: "unsupported-capability",
            message: `Cannot encode dependency package for module "${owner.id}" and role "${role}" in v1`,
          };

          return marker;
        }

        return `{{stack:dependencyPackage=${owner.id}/${role}}}`;
      },
    );

  const visit = (value: FieldValue): FieldValue => {
    if (Predicate.isString(value)) return replace(value);

    if (isFieldArray(value)) return value.map(visit);

    if (Predicate.isObjectKeyword(value) && !isTemplateRef(value))
      return Object.fromEntries(
        Object.entries<FieldValue>(value).map(
          ([key, child]) => [replace(key), visit(child)] as const,
        ),
      );

    return value;
  };

  const fields = Object.entries<FieldValue>(contribution).map(
    ([key, value]) => [key, visit(value)] as const,
  );

  return error === undefined
    ? Effect.succeed({ ...contribution, ...Object.fromEntries(fields) })
    : Effect.fail(error);
};

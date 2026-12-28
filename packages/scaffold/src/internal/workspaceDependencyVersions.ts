import {
  CompositionOperation,
  PlanError,
  type PlanOutcome,
  RepositoryPath,
} from "@repo/domain/Plan";
import type { PackageManagerName } from "@repo/domain/StackConfig";
import { Effect, Option, Predicate, Schema } from "effect";
import { parseDocument } from "yaml";

const stringEntries = Schema.Record(Schema.String, Schema.String);
const overrideEntries = Schema.Record(Schema.String, Schema.Unknown);

const Manifest = Schema.Struct({
  dependencies: Schema.optional(stringEntries),
  devDependencies: Schema.optional(stringEntries),
  peerDependencies: Schema.optional(stringEntries),
  overrides: Schema.optional(overrideEntries),
});

const quote = Schema.encodeSync(Schema.fromJsonString(Schema.String));

const readManifest = (contents: string | undefined) =>
  Option.getOrUndefined(
    Schema.decodeUnknownOption(Schema.fromJsonString(Manifest))(contents),
  );

const declarations = (manifest: typeof Manifest.Type | undefined) => ({
  ...manifest?.peerDependencies,
  ...manifest?.devDependencies,
  ...manifest?.dependencies,
});

const seedOf = (outcome: PlanOutcome | undefined) =>
  Predicate.isTagged(outcome, "complete")
    ? outcome.contents
    : outcome?.seedContents;

const plannedDependencies = (outcome: PlanOutcome) => ({
  ...declarations(readManifest(seedOf(outcome))),
  ...Object.fromEntries(
    Predicate.isTagged(outcome, "composed")
      ? outcome.operations
          .filter(CompositionOperation.guards["json-pkg-deps"])
          .flatMap(({ entries }) =>
            entries.map(({ name, value }) => [name, value]),
          )
      : [],
  ),
});

const rootManifest = RepositoryPath.make("package.json");
const pnpmManifest = RepositoryPath.make("pnpm-workspace.yaml");
const sharedPlatform = "@effect/platform-node-shared";
const exactVersion = /^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/u;

const pnpmOverrides = (contents: string | undefined) => {
  if (contents === undefined) return undefined;

  const value: unknown = parseDocument(contents).toJS();

  return Option.getOrUndefined(Schema.decodeUnknownOption(Manifest)(value))
    ?.overrides;
};

const scopedNpmRequirements = (
  expected: NonNullable<(typeof Manifest.Type)["overrides"]>,
  current: typeof Manifest.Type,
  addedDependencies: ReadonlySet<string>,
) =>
  Object.entries(expected).flatMap(([parent, override]) => {
    if (!addedDependencies.has(parent) || !Schema.is(stringEntries)(override))
      return [];

    const currentScope = current.overrides?.[parent];

    const entries = Schema.is(overrideEntries)(currentScope)
      ? currentScope
      : {};

    const fromRoot = declarations(current);

    return Object.entries(override).flatMap(([name, version]) => {
      const declaration = entries[name] ?? current.overrides?.[name];

      return declaration === version ||
        (declaration === `$${name}` && fromRoot[name] === version)
        ? []
        : [
            `set package.json overrides[${quote(parent)}][${quote(name)}] to ${version}`,
          ];
    });
  });

/**
 * Checks the Effect release and npm peer overrides required by new workspace packages.
 *
 * @internal
 */
export const validateWorkspaceDependencyVersions = Effect.fnUntraced(
  function* ({
    outcomes,
    existingFiles,
    packageManager,
  }: {
    outcomes: ReadonlyArray<PlanOutcome>;
    existingFiles: ReadonlyMap<RepositoryPath, string>;
    packageManager: PackageManagerName;
  }) {
    const currentRoot = readManifest(existingFiles.get(rootManifest));

    const expected = readManifest(
      seedOf(outcomes.find(({ path }) => path === rootManifest)),
    )?.overrides;

    const effectVersion = expected?.[sharedPlatform];

    if (
      currentRoot === undefined ||
      expected === undefined ||
      !Predicate.isString(effectVersion)
    )
      return;

    const additions = outcomes
      .filter(
        ({ path, classification }) =>
          classification === "create" && path.endsWith("/package.json"),
      )
      .map(plannedDependencies)
      .filter(({ effect }) => effect === effectVersion);

    if (additions.length === 0) return;

    const previousPins = [...existingFiles].flatMap(([file, contents]) => {
      if (file !== rootManifest && !file.endsWith("/package.json")) return [];

      const manifest = readManifest(contents);

      return (
        ["dependencies", "devDependencies", "peerDependencies"] as const
      ).flatMap((section) => {
        const effect = manifest?.[section]?.["effect"];

        return effect !== undefined &&
          effect !== effectVersion &&
          exactVersion.test(effect)
          ? [
              `update ${file} ${section}.effect from ${effect} to ${effectVersion}`,
            ]
          : [];
      });
    });

    const overridePath =
      packageManager === "pnpm" ? pnpmManifest : rootManifest;

    const currentShared =
      packageManager === "pnpm"
        ? pnpmOverrides(existingFiles.get(pnpmManifest))?.[sharedPlatform]
        : currentRoot.overrides?.[sharedPlatform];

    const sharedPin =
      packageManager !== "deno" &&
      Predicate.isString(currentShared) &&
      exactVersion.test(currentShared) &&
      currentShared !== effectVersion
        ? [
            `update ${overridePath} override for ${sharedPlatform} to ${effectVersion}`,
          ]
        : [];

    const scoped =
      packageManager === "npm"
        ? scopedNpmRequirements(
            expected,
            currentRoot,
            new Set(additions.flatMap(Object.keys)),
          )
        : [];

    const required = [...previousPins, ...sharedPin, ...scoped];

    if (required.length > 0) {
      return yield* new PlanError({
        message: `New targets require compatible Effect dependencies. Before adding them, ${required.join(", ")}. Update the other Effect packages to the same release.`,
      });
    }
  },
);

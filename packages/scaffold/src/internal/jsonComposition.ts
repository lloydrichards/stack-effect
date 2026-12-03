import { ApplyError } from "@repo/domain/Apply";
import type { JsonCompositionOperation } from "@repo/domain/Plan";
import { Effect, Match, Predicate, Schema } from "effect";

const PackageJson = Schema.Record(Schema.String, Schema.Json);
const PackageJsonFromString = Schema.fromJsonString(PackageJson, { space: 2 });

const isJsonObject = (value: Schema.Json): value is Schema.JsonObject =>
  Predicate.isObject(value);

const assignPackageJsonEntries = Effect.fnUntraced(function* (
  pkg: Record<string, Schema.Json>,
  sectionName: string,
  entries: ReadonlyArray<{ name: string; value: string }>,
) {
  const existingSection = pkg[sectionName];

  if (existingSection !== undefined && !isJsonObject(existingSection)) {
    return yield* new ApplyError({
      message: `Expected package.json field "${sectionName}" to be an object.`,
    });
  }

  // Object.fromEntries defines own keys, so an entry named `__proto__` is
  // written instead of replacing the section's prototype.
  pkg[sectionName] = Object.fromEntries([
    ...Object.entries(existingSection ?? {}),
    ...entries.map((entry) => [entry.name, entry.value] as const),
  ]);
});

const applyJsonOperation = (
  pkg: Record<string, Schema.Json>,
  op: JsonCompositionOperation,
): Effect.Effect<void, ApplyError> =>
  Match.valueTags(op, {
    "json-workspace-members": (o) => {
      pkg[o.field] = o.members;

      return Effect.void;
    },
    "json-pkg-exports": (o) =>
      assignPackageJsonEntries(pkg, "exports", o.entries),
    "json-pkg-deps": (o) => assignPackageJsonEntries(pkg, o.section, o.entries),
    "json-pkg-scripts": (o) =>
      assignPackageJsonEntries(pkg, "scripts", o.entries),
  });

/** @internal */
export const composeJson: (
  contents: string,
  operations: ReadonlyArray<JsonCompositionOperation>,
) => Effect.Effect<string, ApplyError> = Effect.fnUntraced(
  function* (contents, operations) {
    const pkg = yield* Schema.decodeEffect(PackageJsonFromString)(
      contents,
    ).pipe(
      Effect.mapError(
        (error) =>
          new ApplyError({
            message: "Could not parse package.json",
            cause: error,
          }),
      ),
    );

    const mutablePkg = { ...pkg };
    yield* Effect.forEach(
      operations,
      (op) => applyJsonOperation(mutablePkg, op),
      { discard: true },
    );

    const encoded = yield* Schema.encodeEffect(PackageJsonFromString)(
      mutablePkg,
    ).pipe(
      Effect.mapError(
        (error) =>
          new ApplyError({
            message: "Could not encode package.json",
            cause: error,
          }),
      ),
    );

    return `${encoded}\n`;
  },
);

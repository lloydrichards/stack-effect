import { ApplyError } from "@repo/domain/Apply";
import type { JsonCompositionOperation } from "@repo/domain/Plan";
import { Effect, Match, Order, Predicate, Schema } from "effect";

const JsonDocument = Schema.Record(Schema.String, Schema.Json);

const JsonDocumentFromString = Schema.fromJsonString(JsonDocument, {
  space: 2,
});

const isJsonObject = (
  value: Schema.Json | undefined,
): value is Schema.JsonObject =>
  Predicate.isObject(value) && !Array.isArray(value);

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

const isStringArray = Schema.is(Schema.Array(Schema.String));

const mergeEffectUnstableApis = Effect.fnUntraced(function* (
  config: Record<string, Schema.Json>,
  modules: ReadonlyArray<string>,
) {
  const options = config["compilerOptions"];
  const plugins = isJsonObject(options) ? options["plugins"] : undefined;

  if (!isJsonObject(options) || !Array.isArray(plugins)) {
    return yield* new ApplyError({
      message: "Expected compilerOptions.plugins to be an array.",
    });
  }

  const effectPlugins = plugins.filter(
    (plugin): plugin is Schema.JsonObject =>
      // oxlint-disable-next-line typescript/no-unsafe-argument -- Native array and entry inference loses the JSON element type.
      isJsonObject(plugin) && plugin["name"] === "@effect/language-service",
  );

  const [plugin] = effectPlugins;

  if (plugin === undefined || effectPlugins.length !== 1) {
    return yield* new ApplyError({
      message: "Expected exactly one @effect/language-service plugin.",
    });
  }

  const existing = plugin["allowedUnstableApis"];

  if (existing !== undefined && !isStringArray(existing)) {
    return yield* new ApplyError({
      message: "Expected Effect allowedUnstableApis to be an array of strings.",
    });
  }

  const allowedUnstableApis = [
    ...new Set([...(existing ?? []), ...modules]),
  ].sort(Order.String);

  if (
    existing?.length === allowedUnstableApis.length &&
    existing.every((entry, index) => entry === allowedUnstableApis[index])
  ) {
    return false;
  }

  const updatedPlugin = Object.fromEntries([
    ...Object.entries(plugin),
    ["allowedUnstableApis", allowedUnstableApis],
  ]);

  // oxlint-disable-next-line typescript/no-unsafe-assignment -- Native array and entry inference loses the JSON element type.
  config["compilerOptions"] = Object.fromEntries([
    ...Object.entries(options),
    [
      "plugins",
      // oxlint-disable-next-line typescript/no-unsafe-return -- Native array and entry inference loses the JSON element type.
      plugins.map((value) => (value === plugin ? updatedPlugin : value)),
    ],
  ]);

  return true;
});

const applyJsonOperation = (
  pkg: Record<string, Schema.Json>,
  op: JsonCompositionOperation,
): Effect.Effect<boolean, ApplyError> =>
  Match.valueTags(op, {
    "json-workspace-members": (o) => {
      pkg[o.field] = o.members;

      return Effect.succeed(true);
    },
    "json-pkg-exports": (o) =>
      assignPackageJsonEntries(pkg, "exports", o.entries).pipe(Effect.as(true)),
    "json-pkg-deps": (o) =>
      assignPackageJsonEntries(pkg, o.section, o.entries).pipe(Effect.as(true)),
    "json-pkg-scripts": (o) =>
      assignPackageJsonEntries(pkg, "scripts", o.entries).pipe(Effect.as(true)),
    "json-effect-unstable-apis": (o) => mergeEffectUnstableApis(pkg, o.modules),
  });

/** @internal */
export const composeJson: (
  path: string,
  contents: string,
  operations: ReadonlyArray<JsonCompositionOperation>,
) => Effect.Effect<string, ApplyError> = Effect.fnUntraced(
  function* (path, contents, operations) {
    const pkg = yield* Schema.decodeEffect(JsonDocumentFromString)(
      contents,
    ).pipe(
      Effect.mapError(
        (error) =>
          new ApplyError({
            message: `Could not parse ${path}`,
            cause: error,
          }),
      ),
    );

    const mutablePkg = { ...pkg };

    const changed = yield* Effect.forEach(operations, (op) =>
      applyJsonOperation(mutablePkg, op),
    );

    if (!changed.some(Boolean)) return contents;

    const encoded = yield* Schema.encodeEffect(JsonDocumentFromString)(
      mutablePkg,
    ).pipe(
      Effect.mapError(
        (error) =>
          new ApplyError({
            message: `Could not encode ${path}`,
            cause: error,
          }),
      ),
    );

    return `${encoded}\n`;
  },
);

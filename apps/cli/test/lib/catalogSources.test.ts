import { assert, describe, it } from "@effect/vitest";
import { formatCatalogSource, LABS_CATALOG_URL } from "@repo/domain/Catalog";
import { Effect, Option, Result } from "effect";
import { selectionFromFlags } from "../../src/lib/catalogSources";

describe("--catalog flag", () => {
  it.effect("should expand labs to a custom source with the Labs URL", () =>
    Effect.gen(function* () {
      const { sources } = yield* selectionFromFlags(
        Option.some(["official", "labs"]),
        Effect.succeedNone,
      );

      assert.deepStrictEqual(sources.map(formatCatalogSource), [
        "official",
        `labs=${LABS_CATALOG_URL}`,
      ]);
    }),
  );

  it.effect("should reject labs listed both by name and by URL", () =>
    Effect.gen(function* () {
      const result = yield* Effect.result(
        selectionFromFlags(
          Option.some(["labs", `labs=${LABS_CATALOG_URL}`]),
          Effect.succeedNone,
        ),
      );

      assert.isTrue(Result.isFailure(result));
    }),
  );
});

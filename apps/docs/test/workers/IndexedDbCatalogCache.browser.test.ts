import { assert, it } from "@effect/vitest";
import { CatalogCache } from "@repo/scaffold/Catalog";
import { Clock, Effect } from "effect";
import { IndexedDbCatalogCache } from "../../app/workers/IndexedDbCatalogCache";
import { registryUrl } from "../../app/workers/recipe-builder/registry-url";

it.live(
  "should keep the official entry and the newest 10 custom entries when 12 custom sources are written",
  () =>
    Effect.gen(function* () {
      const cache = yield* CatalogCache;
      const officialUrl = registryUrl(
        window.location.origin,
        import.meta.env.BASE_URL,
      );
      const entry = (sourceUrl: string, validatedAt: number) => ({
        sourceUrl,
        bytes: new Uint8Array([1]),
        digest: "digest",
        validatedAt,
      });
      // Newer than any entry another browser test may have left behind.
      const now = yield* Clock.currentTimeMillis;
      const customUrls = Array.from(
        { length: 12 },
        (_, index) => `https://catalog.example.test/catalog.json?v=${index}`,
      );

      yield* cache.write(entry(officialUrl, 0));
      yield* Effect.forEach(customUrls, (url, index) =>
        cache.write(entry(url, now + index)),
      );
      const found = yield* Effect.forEach(customUrls, cache.read);

      assert.deepStrictEqual(
        found.map((cached) => cached?.sourceUrl),
        [undefined, undefined, ...customUrls.slice(2)],
      );
      assert.strictEqual(
        (yield* cache.read(officialUrl))?.sourceUrl,
        officialUrl,
      );
    }).pipe(Effect.provide(IndexedDbCatalogCache)),
);

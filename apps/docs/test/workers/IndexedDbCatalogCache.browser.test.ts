import { assert, it } from "@effect/vitest";
import { CatalogCache } from "@repo/scaffold/Catalog";
import { Clock, Effect } from "effect";
import { IndexedDbCatalogCache } from "../../app/workers/IndexedDbCatalogCache";
import { officialRegistryUrl } from "../../app/workers/recipe-builder/registry-url";

const putIncompleteEntry = (sourceUrl: string) =>
  Effect.callback<void>((resume) => {
    const request = indexedDB.open("stack-effect-catalog");
    request.onerror = () => resume(Effect.die(request.error));
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("documents", "readwrite");
      transaction.oncomplete = () => {
        database.close();
        resume(Effect.void);
      };

      transaction.onabort = () => {
        database.close();
        resume(Effect.die(transaction.error));
      };

      transaction.objectStore("documents").put({ sourceUrl }, sourceUrl);
    };
  });

it.live(
  "keeps the official entry and the newest 10 custom entries when storage contains an incomplete entry",
  () =>
    Effect.gen(function* () {
      const cache = yield* CatalogCache;
      const officialUrl = officialRegistryUrl();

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
      const incompleteUrl = "https://broken.example.test/catalog.json";
      yield* putIncompleteEntry(incompleteUrl);
      assert.isUndefined(yield* cache.read(incompleteUrl));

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

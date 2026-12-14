import { CatalogCacheEntry, CatalogCacheError } from "@repo/domain/Catalog";
import { CatalogCache } from "@repo/scaffold/Catalog";
import { Effect, Layer, Schema } from "effect";
import { officialRegistryUrl } from "./recipe-builder/registry-url";

const databaseName = "stack-effect-catalog";
const storeName = "documents";

// Custom sources and their query-string variants would otherwise pile up forever.
// A selection of more than 10 custom sources evicts its own oldest source.
const maxCustomEntries = 10;
const isCacheEntry = Schema.is(CatalogCacheEntry);

const hasValidationTime = Schema.is(
  Schema.Struct({ validatedAt: Schema.Finite }),
);

const failure = (message: string, cause: unknown) =>
  new CatalogCacheError({ message, cause });

const openDatabase = Effect.callback<IDBDatabase, CatalogCacheError>(
  (resume) => {
    try {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(storeName);
      request.onsuccess = () => resume(Effect.succeed(request.result));
      request.onerror = () =>
        resume(
          Effect.fail(
            failure("Could not open the browser catalog cache.", request.error),
          ),
        );
    } catch (cause) {
      resume(
        Effect.fail(failure("Browser catalog storage is unavailable.", cause)),
      );
    }
  },
);

const withDatabase = <A>(
  use: (database: IDBDatabase) => Effect.Effect<A, CatalogCacheError>,
) =>
  Effect.acquireUseRelease(openDatabase, use, (database) =>
    Effect.sync(() => database.close()),
  );

const read = (sourceUrl: string) =>
  withDatabase((database) =>
    Effect.callback<CatalogCacheEntry | undefined, CatalogCacheError>(
      (resume) => {
        try {
          const transaction = database.transaction(storeName, "readonly");
          const request = transaction.objectStore(storeName).get(sourceUrl);
          request.onsuccess = () => {
            const result: unknown = request.result;
            resume(Effect.succeed(isCacheEntry(result) ? result : undefined));
          };

          request.onerror = () =>
            resume(
              Effect.fail(
                failure(
                  "Could not read the browser catalog cache.",
                  request.error,
                ),
              ),
            );
          transaction.onabort = () =>
            resume(
              Effect.fail(
                failure(
                  "Browser catalog cache read was aborted.",
                  transaction.error,
                ),
              ),
            );
        } catch (cause) {
          resume(
            Effect.fail(
              failure("Could not read the browser catalog cache.", cause),
            ),
          );
        }
      },
    ),
  );

const write = (entry: CatalogCacheEntry) =>
  withDatabase((database) =>
    Effect.callback<void, CatalogCacheError>((resume) => {
      try {
        const transaction = database.transaction(storeName, "readwrite");
        const store = transaction.objectStore(storeName);
        store.put(
          { ...entry, bytes: new Uint8Array(entry.bytes) },
          entry.sourceUrl,
        );
        const officialUrl = officialRegistryUrl();
        const legacyOfficialUrl = new URL(officialUrl);
        legacyOfficialUrl.search = "";
        // Keyed by record so an entry whose value lost its URL still evicts.
        const custom: Array<{ key: IDBValidKey; validatedAt: number }> = [];
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const current = cursor.result;

          if (current === null) {
            custom
              .sort((a, b) => b.validatedAt - a.validatedAt)
              .slice(maxCustomEntries)
              .forEach(({ key }) => store.delete(key));

            return;
          }

          if (
            current.primaryKey !== officialUrl &&
            current.primaryKey !== legacyOfficialUrl.href
          ) {
            const value: unknown = current.value;
            custom.push({
              key: current.primaryKey,
              validatedAt: hasValidationTime(value)
                ? value.validatedAt
                : Number.NEGATIVE_INFINITY,
            });
          }

          current.continue();
        };

        transaction.oncomplete = () => resume(Effect.void);
        transaction.onerror = () =>
          resume(
            Effect.fail(
              failure(
                "Could not write the browser catalog cache.",
                transaction.error,
              ),
            ),
          );
        transaction.onabort = () =>
          resume(
            Effect.fail(
              failure(
                "Browser catalog cache write was aborted.",
                transaction.error,
              ),
            ),
          );
      } catch (cause) {
        resume(
          Effect.fail(
            failure("Could not write the browser catalog cache.", cause),
          ),
        );
      }
    }),
  );

export const IndexedDbCatalogCache = Layer.succeed(
  CatalogCache,
  CatalogCache.of({ read, write }),
);

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Data, Effect, Schema } from "effect";
import {
  generateCatalogRegistryAssets,
  publishableCatalog,
  publishedCatalogs,
} from "./catalog-registry-assets";

const publicDirectory = fileURLToPath(new URL("../public/", import.meta.url));

class CatalogBuildUnreadable extends Data.TaggedError(
  "CatalogBuildUnreadable",
)<{ readonly cause: unknown }> {}

const isMissingFile = Schema.is(
  Schema.Struct({ code: Schema.Literal("ENOENT") }),
);

await Effect.runPromise(
  Effect.gen(function* () {
    // Publish each catalog workspace's build output, refusing a missing or
    // stale build so the site never serves definitions it did not check.
    const assets = yield* generateCatalogRegistryAssets();
    yield* Effect.forEach(publishedCatalogs, (catalog) =>
      Effect.tryPromise({
        try: () => readFile(catalog.build, "utf8"),
        catch: (cause) => new CatalogBuildUnreadable({ cause }),
      }).pipe(
        Effect.asSome,
        Effect.catchIf(
          ({ cause }) => isMissingFile(cause),
          () => Effect.succeedNone,
        ),
        Effect.flatMap((built) =>
          publishableCatalog(catalog, built, assets[catalog.asset]),
        ),
      ),
    );
    yield* Effect.forEach(Object.entries(assets), ([path, source]) =>
      Effect.promise(async () => {
        const destination = join(publicDirectory, path.slice(1));
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, source);
      }),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

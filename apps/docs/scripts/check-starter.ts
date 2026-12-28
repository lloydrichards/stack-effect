/// <reference types="@types/bun" />

import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  CatalogDocument,
  TargetIdentity,
  TargetKind,
} from "@repo/domain/Catalog";
import { Runtime, StackConfig } from "@repo/domain/StackConfig";
import { RecipePreviewer } from "@repo/scaffold/Apply";
import { file, semver } from "bun";
import { Console, Effect, Layer, Path, Result, Schema } from "effect";
import {
  AUTHOR_CATALOG_ASSET_PATH,
  CATALOG_ASSET_PATH,
} from "./catalog-registry-assets";

const Version = Schema.Struct({ version: Schema.NonEmptyString });

const AuthorManifest = Schema.Struct({
  ...Version.fields,
  peerDependencies: Schema.Struct({ effect: Schema.NonEmptyString }),
});

const StarterManifest = Schema.Struct({
  dependencies: Schema.Struct({
    "@stack-effect/author": Schema.NonEmptyString,
    effect: Schema.NonEmptyString,
  }),
  devDependencies: Schema.Struct({ "stack-effect": Schema.NonEmptyString }),
});

class StarterCheckError extends Schema.TaggedError<
  StarterCheckError,
  { readonly brand: unique symbol }
>()("StarterCheckError", { message: Schema.String }) {}

const read = (path: string) =>
  Effect.promise(() => file(new URL(path, import.meta.url)).text());

const program = Layer.unwrap(
  Effect.gen(function* () {
    const decodeCatalog = Schema.decodeEffect(
      Schema.fromJsonString(CatalogDocument),
    );

    const [official, authorCatalog, cli, author] = yield* Effect.all([
      read(`../public${CATALOG_ASSET_PATH}`).pipe(
        Effect.flatMap(decodeCatalog),
      ),
      read(`../public${AUTHOR_CATALOG_ASSET_PATH}`).pipe(
        Effect.flatMap(decodeCatalog),
      ),
      read("../../cli/package.json").pipe(
        Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Version))),
      ),
      read("../../../packages/author/package.json").pipe(
        Effect.flatMap(
          Schema.decodeEffect(Schema.fromJsonString(AuthorManifest)),
        ),
      ),
    ]);

    const previewLayer = RecipePreviewer.layer.pipe(
      Layer.provide(
        CatalogReader.fromFragments([official, authorCatalog], {
          allowFinalizeScripts: true,
          sources: [
            { name: "official", requires: official.requires ?? [] },
            { name: "author", requires: authorCatalog.requires ?? [] },
          ],
        }),
      ),
      Layer.provide([MemoryFileSystem.layer, Path.layer]),
      Layer.provide(BrowserCrypto.layer),
    );

    const check = Effect.forEach(
      [
        Runtime.cases.bun.make({}),
        Runtime.cases.node.make({ packageManager: "npm" }),
      ],
      (runtime) =>
        Effect.gen(function* () {
          const previewer = yield* RecipePreviewer;

          const { files } = yield* previewer.preview({
            recipe: {
              targets: [
                {
                  target: new TargetIdentity({
                    kind: TargetKind.make("catalog"),
                    name: "",
                  }),
                  modules: [],
                },
              ],
            },
            config: new StackConfig({ name: "registry", runtime }),
          });

          const manifest = files.find(
            ({ path }) => path === "apps/catalog-registry/package.json",
          );

          if (!manifest)
            return yield* new StarterCheckError({
              message: `${runtime._tag} starter did not generate apps/catalog-registry/package.json`,
            });

          const { dependencies, devDependencies } = yield* Schema.decodeEffect(
            Schema.fromJsonString(StarterManifest),
          )(manifest.contents);

          const mismatches = [
            {
              name: "stack-effect",
              version: cli.version,
              range: devDependencies["stack-effect"],
            },
            {
              name: "@stack-effect/author",
              version: author.version,
              range: dependencies["@stack-effect/author"],
            },
            {
              name: "effect (author peer)",
              version: dependencies.effect,
              range: author.peerDependencies.effect,
            },
          ]
            .values()
            .filter(({ version, range }) => !semver.satisfies(version, range))
            .map(
              ({ name, version, range }) =>
                `${name}@${version} does not satisfy ${range}`,
            )
            .toArray();

          if (mismatches.length > 0)
            return yield* new StarterCheckError({
              message: `${runtime._tag} catalog starter has incompatible dependencies.\n  ${mismatches.join("\n  ")}`,
            });

          yield* Console.log(
            `PASS  ${runtime._tag} catalog starter matches the release manifests`,
          );
        }),
      { discard: true },
    );

    return Layer.effectDiscard(check).pipe(Layer.provide(previewLayer));
  }),
);

const result = await Layer.build(program).pipe(
  Effect.scoped,
  Effect.result,
  Effect.runPromise,
);

if (Result.isFailure(result)) {
  process.stderr.write(`${result.failure.message}\n`);
  process.exitCode = 1;
}

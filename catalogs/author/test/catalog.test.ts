import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import { CatalogDocument } from "@repo/domain/Catalog";
import { Effect, FileSystem, Path, Predicate, Schema } from "effect";
import { exportAuthorCatalog } from "../src/service";

const authorDocument = exportAuthorCatalog.pipe(
  Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(CatalogDocument))),
);

const readRelative = Effect.fnUntraced(function* (url: URL) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return yield* fs.readFileString(yield* path.fromFileUrl(url));
}, Effect.provide(NodeServices.layer));

const contentsOf = (path: string) =>
  authorDocument.pipe(
    Effect.map((document) =>
      [...document.targets, ...document.modules]
        .flatMap((definition) => definition.contributions)
        .flatMap((contribution) =>
          Predicate.isTagged(contribution, "file") && contribution.path === path
            ? [contribution.contents]
            : [],
        ),
    ),
  );

const PackageJson = Schema.fromJsonString(
  Schema.Struct({
    peerDependencies: Schema.optional(
      Schema.Record(Schema.String, Schema.String),
    ),
  }),
);

layer(NodeServices.layer)("author catalog", (it) => {
  it.effect(
    "should publish only its own definitions when it requires official",
    () =>
      Effect.gen(function* () {
        const document = yield* authorDocument;
        assert.deepStrictEqual(document.requires, ["official"]);
        assert.deepStrictEqual(
          document.targets.map((target) => target.kind),
          ["catalog"],
        );
        assert.deepStrictEqual(
          document.modules.map((module) => module.id),
          ["workspace-catalog-starter-effect-apis", "catalog-starter"],
        );
        assert.include(
          document.requiredCapabilities,
          "contribution:tsconfig-effect-unstable-apis",
        );
      }),
  );

  it.effect("flags edits to the registry TypeScript config for review", () =>
    Effect.gen(function* () {
      const document = yield* authorDocument;

      const registry = document.targets.find(
        (target) => target.kind === "catalog",
      );

      assert.isDefined(registry);
      assert.deepInclude(registry.contributions, {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.json",
        contents: yield* readRelative(
          new URL("../templates/catalog/tsconfig.json", import.meta.url),
        ),
        conflictOnModify: true,
      });
    }),
  );

  it.effect(
    "should reference no repository package except the workspace TS config when generated",
    () =>
      Effect.gen(function* () {
        const json = yield* exportAuthorCatalog;

        // The only @repo package is the generated workspace's own TS config.
        const references = [...json.matchAll(/@repo\/[a-z-]+/g)].map(
          ([match]) => match,
        );

        assert.deepStrictEqual(
          [...new Set(references)],
          ["@repo/config-typescript"],
        );
      }),
  );

  it.effect(
    "should pin Effect packages to the author package peer when the catalog target is generated",
    () =>
      Effect.gen(function* () {
        const author = yield* Schema.decodeEffect(PackageJson)(
          yield* readRelative(
            new URL("../../../packages/author/package.json", import.meta.url),
          ),
        );

        const [template] = yield* contentsOf(
          "{{stack:targetPath}}/package.json",
        );

        assert.isDefined(template);

        const pins = [
          ...template.matchAll(
            /"((?:@effect\/[^"]+)|effect|\{\{[^"]+)": "([^"]+)"/g,
          ),
        ].map(([, , version]) => version);

        assert.isNotEmpty(pins);
        assert.deepStrictEqual(
          [...new Set(pins)],
          [author.peerDependencies?.["effect"]],
        );
      }),
  );
});

describe("nested tool configs", () => {
  // Formatters use the nearest config without merging, so the catalog target
  // repeats the workspace options. These copies must follow the official ones.
  const official = (path: string) =>
    new URL(`../../official/templates/${path}`, import.meta.url);

  const author = (path: string) =>
    new URL(`../templates/catalog/${path}`, import.meta.url);

  it.effect(
    "should repeat the official oxfmt options when the catalog target also skips templates",
    () =>
      Effect.gen(function* () {
        const expected = (yield* readRelative(
          official("workspace-quality-oxfmt/_oxfmtrc.jsonc"),
        ))
          .replace("./node_modules/", "../../node_modules/")
          .replace(
            '"**/.turbo/**"\n  ]\n}',
            '"**/.turbo/**",\n    "templates/**",\n  ],\n}',
          );

        const actual = (yield* readRelative(author("_oxfmtrc.jsonc")))
          .split("\n")
          .filter((line) => !line.startsWith("//"))
          .join("\n");

        assert.strictEqual(actual, expected);
      }),
  );

  it.effect(
    "should repeat the official dprint config when the catalog target also skips templates",
    () =>
      Effect.gen(function* () {
        const Config = Schema.fromJsonString(
          Schema.StructWithRest(
            Schema.Struct({ excludes: Schema.Array(Schema.String) }),
            [Schema.Record(Schema.String, Schema.Unknown)],
          ),
        );

        const decode = Schema.decodeEffect(Config);

        const expected = yield* decode(
          yield* readRelative(official("workspace-quality-dprint/dprint.json")),
        );

        const actual = yield* decode(
          yield* readRelative(author("dprint.json")),
        );

        assert.deepStrictEqual(actual, {
          ...expected,
          excludes: [...expected.excludes, "templates/**"],
        });
      }),
  );
});

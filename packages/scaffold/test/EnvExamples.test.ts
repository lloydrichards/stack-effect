import { assert, describe, it } from "@effect/vitest";
import { CatalogReader } from "@repo/catalog/Catalog";
import { Effect } from "effect";
import {
  app,
  apply,
  capture,
  module,
  pipelineLayer,
  plan,
  readFile,
  target,
  writeFiles,
} from "./fixtures/scaffold";

const path = "packages/app/.env.example";

const entry = (id: string, name: string, value: string, commented = false) =>
  module(id, "package", {
    contributions: [
      { _tag: "env-example", path, name, comment: name, value, commented },
    ],
  });

const catalog = pipelineLayer(
  CatalogReader.fromFragments([
    {
      targets: [target("package")],
      modules: [
        entry("http", "PORT", "9000"),
        entry("also-http", "PORT", "9000"),
        entry("secret", "TOKEN", "", true),
        entry("different", "PORT", "8080"),
      ],
    },
  ]),
);

describe("environment examples", () => {
  it.effect(
    "merges by key and preserves edited, commented and multiline assignments",
    () =>
      Effect.gen(function* () {
        const previous =
          '# team notes\r\nexport PORT = 7777\r\nTEXT="first\r\nTOKEN=inside a value\r\nlast"';

        yield* writeFiles({
          [path]: previous,
          "packages/app/.env": "TOKEN=private\n",
        });
        const selection = app("http", "also-http", "secret");
        const expected = previous + "\r\n# TOKEN\r\n# TOKEN=\r\n";
        const preview = yield* capture(selection);
        assert.strictEqual(
          (yield* preview.resolve([])).files.find((file) => file.path === path)
            ?.contents,
          expected,
        );
        yield* apply(yield* plan(selection), []);
        assert.strictEqual(yield* readFile(path), expected);
        assert.strictEqual(
          yield* readFile("packages/app/.env"),
          "TOKEN=private\n",
        );
        assert.strictEqual(
          (yield* plan(selection)).outcomes.find((file) => file.path === path)
            ?.classification,
          "unchanged",
        );
      }).pipe(Effect.provide(catalog)),
  );

  it.effect(
    "rejects inconsistent declarations even when the file does not exist",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const error = yield* Effect.flip(plan(app("http", "different")));
        assert.include(
          error.message,
          "Conflicting environment examples for PORT",
        );
      }).pipe(Effect.provide(catalog)),
  );
});

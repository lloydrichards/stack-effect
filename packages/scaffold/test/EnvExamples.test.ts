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
        module("grouped", "package", {
          contributions: [
            {
              _tag: "env-example",
              path,
              group: "Server",
              name: "PORT",
              value: "9000",
              comment: "",
              commented: false,
            },
            {
              _tag: "env-example",
              path,
              group: "Server",
              name: "HOST",
              value: "0.0.0.0",
              comment: "",
              commented: true,
            },
            {
              _tag: "env-example",
              path,
              group: "AI chat",
              name: "API_KEY",
              value: "<SECRET-KEY>",
              comment: "",
              commented: false,
            },
          ],
        }),
      ],
    },
  ]),
);

describe("environment examples", () => {
  it.effect("puts a blank line between generated entries", () =>
    Effect.gen(function* () {
      yield* writeFiles({});
      yield* apply(yield* plan(app("http", "secret")), []);

      assert.strictEqual(
        yield* readFile(path),
        "# PORT\nPORT=9000\n\n# TOKEN\n# TOKEN=\n",
      );
    }).pipe(Effect.provide(catalog)),
  );

  it.effect(
    "groups settings and adds missing keys to an existing section",
    () =>
      Effect.gen(function* () {
        const selection = app("grouped");

        yield* writeFiles({});
        yield* apply(yield* plan(selection));

        assert.strictEqual(
          yield* readFile(path),
          "# Copy to .env for local development. Keep real credentials out of Git.\n\n# AI chat\nAPI_KEY=<SECRET-KEY>\n\n# Server\n# HOST=0.0.0.0\nPORT=9000\n",
        );

        yield* writeFiles({
          [path]: "# Server\r\nPORT=7777\r\n\r\n# Local notes\r\n",
        });

        const expected =
          "# Server\r\nPORT=7777\r\n# HOST=0.0.0.0\r\n\r\n# Local notes\r\n\r\n# AI chat\r\nAPI_KEY=<SECRET-KEY>\r\n";

        const captured = yield* capture(selection);

        assert.strictEqual(
          (yield* captured.resolve([])).files.find((file) => file.path === path)
            ?.contents,
          expected,
        );

        yield* apply(captured.plan);
        assert.strictEqual(yield* readFile(path), expected);
        assert.strictEqual(
          (yield* plan(selection)).outcomes.find((file) => file.path === path)
            ?.classification,
          "unchanged",
        );
      }).pipe(Effect.provide(catalog)),
  );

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
        const expected = previous + "\r\n\r\n# TOKEN\r\n# TOKEN=\r\n";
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

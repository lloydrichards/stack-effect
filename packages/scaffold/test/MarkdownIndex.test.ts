import { assert, describe, it } from "@effect/vitest";
import { CatalogReader } from "@repo/catalog/Catalog";
import { Effect, FileSystem } from "effect";
import {
  app,
  apply,
  capture,
  decideAll,
  module,
  pipelineLayer,
  plan,
  readFile,
  repositoryRoot,
  target,
  writeFiles,
} from "./fixtures/scaffold";

const indexPath = "packages/app/.docs/README.md";
const guidePath = "packages/app/.docs/development/telemetry.md";
const previousParagraph = "Use the project guides for your app.";

const plainSeed =
  "# Project guides\n\n## Installed guides\n\nFind your guide here.\n\n";

const seed = plainSeed + "<!-- stack-effect:guide -->\n";

const link = "- [Telemetry](development/telemetry.md) — Trace a request.";

const layer = pipelineLayer(
  CatalogReader.fromFragments([
    {
      targets: [
        target("package", {
          contributions: [
            {
              _tag: "markdown-index",
              path: "{{stack:targetPath}}/.docs/README.md",
              contents: seed,
              previousParagraphs: [previousParagraph],
              guides: [
                {
                  sectionId: "telemetry",
                  path: "development/telemetry.md",
                  label: "Telemetry",
                  description: "Trace a request.",
                },
              ],
            },
          ],
        }),
      ],
      modules: [
        module("unseeded", "package", {
          contributions: [
            {
              _tag: "jsx-slot",
              path: "{{stack:targetPath}}/.docs/development/telemetry.md",
              slotId: "example",
              content: "<Example />",
            },
          ],
        }),
        module("telemetry", "package", {
          contributions: [
            {
              _tag: "file",
              path: "{{stack:targetPath}}/.docs/development/telemetry.md",
              contents: "# Telemetry\n",
            },
          ],
        }),
      ],
    },
  ]),
);

describe("Markdown index", () => {
  it.effect(
    "omits a guide when its missing composition target is skipped",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        const captured = yield* capture(app("unseeded"));
        const decisions = decideAll(captured.plan, "skip");
        assert.deepStrictEqual(
          decisions.map(({ path }) => path),
          [guidePath],
        );
        const preview = yield* captured.resolve(decisions);
        assert.strictEqual(
          preview.files.find((file) => file.path === indexPath)?.contents,
          plainSeed,
        );
        yield* apply(captured.plan, decisions);
        assert.strictEqual(yield* readFile(indexPath), plainSeed);
      }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "places new links before trailing notes and keeps hand-edited entries when the guide exists",
    () =>
      Effect.gen(function* () {
        const notes = "\n## Next steps\n\nInvestigate retries.\n";
        yield* writeFiles({ [indexPath]: plainSeed + notes });
        const preview = yield* (yield* capture(app("telemetry"))).resolve([]);
        yield* apply(yield* plan(app("telemetry")));
        const actual = yield* readFile(indexPath);
        assert.strictEqual(
          preview.files.find((file) => file.path === indexPath)?.contents,
          actual,
        );
        assert.include(actual, link);
        assert.notInclude(actual, "<!-- stack-effect:");
        assert.isTrue(actual.endsWith(notes));

        const annotated = actual.replace(
          link,
          "- [Our traces](./development/telemetry.md) — Start with the canary.",
        );

        yield* writeFiles({ [indexPath]: annotated });
        yield* apply(yield* plan(app()));
        assert.strictEqual(yield* readFile(indexPath), annotated);
      }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "removes a missing guide's generated entry and asks before deleting an edited entry",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        yield* apply(yield* plan(app("telemetry")));
        const fs = yield* FileSystem.FileSystem;
        const indexed = yield* readFile(indexPath);
        yield* fs.remove(`${repositoryRoot}/${guidePath}`);

        const annotated = indexed.replace(
          link,
          link + " See the canary first.",
        );

        yield* writeFiles({ [indexPath]: annotated });
        const conflict = yield* plan(app());
        assert.deepStrictEqual(
          conflict.conflicts.map((item) => String(item.path)),
          [indexPath],
        );
        yield* apply(conflict, decideAll(conflict, "skip"));
        assert.strictEqual(yield* readFile(indexPath), annotated);

        yield* writeFiles({ [indexPath]: indexed });
        yield* apply(yield* plan(app()));
        const updated = yield* readFile(indexPath);
        assert.notInclude(updated, link);
        const repeat = yield* apply(yield* plan(app()));
        assert.deepStrictEqual(repeat.skipped.map(String), [indexPath]);
      }).pipe(Effect.provide(layer)),
  );

  it.effect("keeps edits in a previously marked index", () =>
    Effect.gen(function* () {
      const old =
        seed +
        "\n<!-- stack-effect:section telemetry -->\n\n" +
        "- [Canary traces](development/telemetry.md) — Our team notes.\n\n" +
        "<!-- stack-effect:end telemetry -->\n";

      yield* writeFiles({ [indexPath]: old, [guidePath]: "# Telemetry\n" });
      yield* apply(yield* plan(app()));
      assert.strictEqual(yield* readFile(indexPath), old);
    }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "adopts an edited predecessor only when its signature is a top-level paragraph",
    () =>
      Effect.gen(function* () {
        const old = `# Our notes\r\n\r\n${previousParagraph}\r\n\r\nOur command.\r\n`;
        yield* writeFiles({
          [indexPath]: old,
          [guidePath]: "Edited telemetry instructions.",
        });
        yield* apply(yield* plan(app()));
        const adopted = yield* readFile(indexPath);
        assert.isTrue(adopted.startsWith(old));
        assert.include(
          adopted,
          "## Installed guides\r\n\r\nFind your guide here.",
        );
        assert.include(adopted, link);
        assert.notInclude(adopted, "<!-- stack-effect:");
        assert.notInclude(adopted.replaceAll("\r\n", ""), "\n");
        assert.strictEqual(
          yield* readFile(guidePath),
          "Edited telemetry instructions.",
        );
        yield* writeFiles({
          [indexPath]: `# A different index\n\n\`\`\`md\n${previousParagraph}\n\`\`\`\n`,
        });
        assert.deepStrictEqual(
          (yield* plan(app())).conflicts.map((item) => String(item.path)),
          [indexPath],
        );
      }).pipe(Effect.provide(layer)),
  );
});

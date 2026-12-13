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

const plainSeed =
  "# Project guides\n\n## Installed guides\n\nFind your guide here.\n";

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
              contents: plainSeed + "\n<!-- stack-effect:guide -->\n",
              previousParagraphs: ["See the project notes."],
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

  for (const [name, contents] of [
    ["missing heading", "# Our guide index\n"],
    ["duplicate heading", plainSeed + "## Installed guides\n"],
    ["previous format", plainSeed + "<!-- stack-effect:guide -->\n"],
  ] as const) {
    it.effect("requires a decision for an index with " + name, () =>
      Effect.gen(function* () {
        yield* writeFiles({
          [indexPath]: contents,
          [guidePath]: "# Telemetry\n",
        });
        const captured = yield* capture(app());
        assert.deepStrictEqual(
          captured.plan.conflicts.map(({ path }) => String(path)),
          [indexPath],
        );
        yield* apply(captured.plan, decideAll(captured.plan, "skip"));
        assert.strictEqual(yield* readFile(indexPath), contents);

        const override = decideAll(captured.plan, "override");
        const preview = yield* captured.resolve(override);
        yield* apply(captured.plan, override);
        const updated = yield* readFile(indexPath);
        assert.strictEqual(
          preview.files.find(({ path }) => path === indexPath)?.contents,
          updated,
        );
        assert.include(updated, link);
        assert.notInclude(updated, "<!-- stack-effect:");
      }).pipe(Effect.provide(layer)),
    );
  }
});

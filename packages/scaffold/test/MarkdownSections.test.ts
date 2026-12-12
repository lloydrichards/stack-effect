import { assert, describe, it } from "@effect/vitest";
import { CatalogReader } from "@repo/catalog/Catalog";
import { Effect, FileSystem } from "effect";
import {
  app,
  apply,
  capture,
  decideAll,
  module,
  paths,
  pipelineLayer,
  plan,
  readFile,
  repositoryRoot,
  target,
  writeFiles,
} from "./fixtures/scaffold";

const path = "packages/app/.docs/telemetry.md";

const section = (
  name: string,
  sectionId: string,
  contents: string,
  title = "Telemetry",
) =>
  module(name, "package", {
    contributions: [
      {
        _tag: "markdown-section",
        path: "{{stack:targetPath}}/.docs/telemetry.md",
        title,
        sectionId,
        contents,
      },
    ],
  });

const pipeline = pipelineLayer(
  CatalogReader.fromFragments([
    {
      targets: [target("package")],
      modules: [
        section(
          "collector",
          "local",
          "## Local\n\nStart {{stack:targetName}}.",
        ),
        section(
          "collector-alias",
          "local",
          "## Local\n\nStart {{stack:targetName}}.",
        ),
        section("inspector", "inspector", "## Inspector\n\nInspect the app."),
        section("different-body", "local", "## Different"),
        section("different-title", "other", "## Other", "Other guide"),
        section("open-fence", "example", "## Example\n\n~~~sh\necho hi"),
        section(
          "reserved",
          "unsafe",
          "## Example\n\n<!-- stack-effect:guide -->",
        ),
      ],
    },
  ]),
);

describe("Markdown sections", () => {
  it.effect(
    "produces the same guide for a fresh selection and an incremental add in either order",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});

        const initial = yield* capture(
          app("collector", "inspector", "collector-alias"),
        );

        const expected = (yield* initial.resolve([])).files.find(
          (file) => file.path === path,
        )?.contents;

        assert.isString(expected);
        assert.include(expected, "Start app.");
        assert.lengthOf(expected?.match(/## Local\n/gu) ?? [], 1);

        for (const [first, second] of [
          ["collector", "inspector"],
          ["inspector", "collector"],
        ] as const) {
          const root = `/projects/${first}`;
          yield* writeFiles({}, root);
          yield* apply(
            yield* plan(app(first), { repositoryRoot: root }),
            [],
            root,
          );
          yield* apply(
            yield* plan(app(second), { repositoryRoot: root }),
            [],
            root,
          );
          assert.strictEqual(yield* readFile(path, root), expected);
        }
      }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "preserves edited Markdown, the UTF-8 byte order mark, and CRLF on add and replay",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        yield* apply(yield* plan(app("collector")));

        const edited =
          (yield* readFile(path))
            .replace(
              "# Telemetry\n\n<!-- stack-effect:guide -->",
              "\uFEFF<!-- stack-effect:guide -->\n\n# My guide",
            )
            .replace(
              "## Local\n\nStart app.",
              "## My local setup\n\nStep changed.",
            )
            .replace(
              "<!-- stack-effect:section local -->",
              "Notes from the team.\n\n<!-- stack-effect:section local -->",
            )
            .replace(/\n/gu, "\r\n") +
          "\r\n````md\r\n<!-- stack-effect:section inspector -->\r\n````\r\n\r\n    <!-- stack-effect:section inspector -->";

        yield* writeFiles({ [path]: edited });

        const incremental = yield* capture(app("inspector"));
        const preview = yield* incremental.resolve([]);
        yield* apply(incremental.plan);
        const fs = yield* FileSystem.FileSystem;
        const bytes = yield* fs.readFile(`${repositoryRoot}/${path}`);

        const updated = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
          bytes,
        );

        assert.strictEqual(preview.files[0]?.contents, updated);
        assert.include(updated, "## Inspector\r\n\r\nInspect the app.");
        assert.strictEqual(
          updated.replace(
            /<!-- stack-effect:section inspector -->\r\n[\s\S]*?<!-- stack-effect:end inspector -->\r\n\r\n/u,
            "",
          ),
          edited,
        );
        const replay = yield* plan(app("collector", "inspector"));
        assert.deepStrictEqual(
          replay.outcomes.map(({ classification }) => classification),
          ["unchanged"],
        );
        assert.deepStrictEqual((yield* apply(replay)).skipped, paths(path));
        assert.deepStrictEqual(
          yield* fs.readFile(`${repositoryRoot}/${path}`),
          bytes,
        );
      }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "adds a section after raw HTML and fenced examples and preserves both on replay",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        yield* apply(yield* plan(app("inspector")));

        const example = [
          "",
          "```html",
          "<pre>",
          "```",
          "",
          '<pre class="example">',
          "```",
          "<!-- stack-effect:section local -->",
          "</pre>",
        ].join("\n");

        const edited = (yield* readFile(path)) + example;
        yield* writeFiles({ [path]: edited });
        const addition = yield* capture(app("collector"));
        assert.isEmpty(addition.plan.conflicts);
        const preview = yield* addition.resolve([]);
        yield* apply(addition.plan);
        const updated = yield* readFile(path);
        assert.strictEqual(preview.files[0]?.contents, updated);
        assert.isTrue(updated.startsWith(edited + "\n\n"));
        assert.include(updated.slice(edited.length), "## Local\n\nStart app.");
        const replay = yield* apply(yield* plan(app("collector")));
        assert.deepStrictEqual(replay.skipped, paths(path));
        assert.strictEqual(yield* readFile(path), updated);
      }).pipe(Effect.provide(pipeline)),
  );

  for (const [name, contents] of [
    ["unmanaged", "# Existing project notes\n"],
    ["empty", ""],
    ["unclosed HTML block", "<!-- stack-effect:guide -->\n\n<pre>\nnotes"],
    ["unclosed code fence", "<!-- stack-effect:guide -->\n\n~~~text\nnotes"],
    [
      "damaged",
      "<!-- stack-effect:guide -->\n<!-- stack-effect:section local -->\n## Local",
    ],
  ] as const) {
    it.effect(`requires a decision before replacing a ${name} guide`, () =>
      Effect.gen(function* () {
        yield* writeFiles({ [path]: contents });
        const planned = yield* plan(app("collector", "inspector"));
        assert.deepStrictEqual(
          planned.conflicts.map(({ path }) => path),
          [path],
        );
        yield* apply(planned, decideAll(planned, "skip"));
        assert.strictEqual(yield* readFile(path), contents);
        yield* apply(planned, decideAll(planned, "override"));
        assert.include(yield* readFile(path), "## Inspector");
      }).pipe(Effect.provide(pipeline)),
    );
  }

  it.effect(
    "rejects catalog sections with incompatible ownership or reserved markers",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});

        for (const other of [
          "different-body",
          "different-title",
          "reserved",
          "open-fence",
        ]) {
          const error = yield* Effect.flip(plan(app("collector", other)));
          assert.strictEqual(error._tag, "PlanError");
          assert.include(error.message, path);
        }
      }).pipe(Effect.provide(pipeline)),
  );
});

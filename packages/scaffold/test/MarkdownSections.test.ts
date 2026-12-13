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
  selected,
  selection,
  target,
  writeFiles,
} from "./fixtures/scaffold";

const path = "packages/app/.docs/telemetry.md";
const sharedPath = ".docs/telemetry.md";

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
      targets: [target("package"), target("server")],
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
        module("package-telemetry", "package", {
          contributions: [
            {
              _tag: "markdown-section",
              path: sharedPath,
              title: "Telemetry",
              sectionId: "library",
              contents: "## {{stack:targetName}} setup\n\nStart the collector.",
            },
          ],
        }),
        module("server-telemetry", "server", {
          contributions: [
            {
              _tag: "markdown-section",
              path: sharedPath,
              title: "Telemetry",
              sectionId: "server",
              contents: "## Server setup\n\nExport telemetry.",
            },
          ],
        }),
        section("issue", "issue", "## Check the issue\n", "Issue #"),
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
  it.effect("writes and recognizes a title ending in a literal hash", () =>
    Effect.gen(function* () {
      yield* writeFiles({});

      const captured = yield* capture(app("issue"));
      const preview = yield* captured.resolve([]);

      assert.deepStrictEqual((yield* apply(captured.plan)).failed, []);

      const contents = yield* readFile(path);
      assert.strictEqual(contents, "# Issue # #\n\n## Check the issue\n");
      assert.strictEqual(
        preview.files.find((file) => file.path === path)?.contents,
        contents,
      );

      const replay = yield* plan(app("issue"));
      assert.strictEqual(
        replay.outcomes.find((file) => file.path === path)?.classification,
        "unchanged",
      );
    }).pipe(Effect.provide(pipeline)),
  );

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
        assert.notInclude(expected, "<!-- stack-effect:");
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

  it.effect("preserves a shared guide section from another target kind", () =>
    Effect.gen(function* () {
      yield* writeFiles({
        "packages/app/package.json": '{"name":"@repo/app"}\n',
      });
      yield* apply(yield* plan(app("package-telemetry")));

      const edited = (yield* readFile(sharedPath)).replace(
        "Start the collector.",
        "Start the staging collector.",
      );

      yield* writeFiles({ [sharedPath]: edited });

      const server = selection(selected("server", "api", "server-telemetry"));
      const addition = yield* capture(server);
      assert.isEmpty(addition.plan.conflicts);

      const preview = yield* addition.resolve([]);
      const expected = edited + "\n## Server setup\n\nExport telemetry.\n";

      assert.strictEqual(
        preview.files.find((file) => file.path === sharedPath)?.contents,
        expected,
      );
      yield* apply(addition.plan);
      assert.strictEqual(yield* readFile(sharedPath), expected);
      assert.deepStrictEqual(
        (yield* apply(yield* plan(server))).skipped,
        paths(sharedPath),
      );
    }).pipe(Effect.provide(pipeline)),
  );

  it.effect(
    "preserves edited Markdown, the UTF-8 byte order mark, and CRLF on add and replay",
    () =>
      Effect.gen(function* () {
        yield* writeFiles({});
        yield* apply(yield* plan(app("collector")));

        const edited =
          "\uFEFF" +
          (yield* readFile(path))
            .replace("## Local", "Notes from the team.\n\n## Local")
            .replace("Start app.", "Step changed.")
            .replace(/\n/gu, "\r\n") +
          "\r\n~~~~md\r\n## Inspector\r\n~~~~\r\n\r\n    ## Inspector";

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
          updated.replace(/## Inspector\r\n\r\nInspect the app\.\r\n\r\n/u, ""),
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
          "## Local",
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
    ["renamed heading", "# Telemetry\n\n## Our local collector\n"],
    ["duplicate heading", "# Telemetry\n\n## Local\n\n## Local\n"],
    ["unclosed HTML block", "# Telemetry\n\n<pre>\nnotes"],
    ["unclosed code fence", "# Telemetry\n\n~~~text\nnotes"],
    [
      "previous format",
      "# Telemetry\n\n<!-- stack-effect:guide -->\n\n## Local",
    ],
  ] as const) {
    it.effect(`requires a decision before replacing a ${name} guide`, () =>
      Effect.gen(function* () {
        yield* writeFiles({ [path]: contents });
        const captured = yield* capture(app("collector", "inspector"));
        const planned = captured.plan;
        assert.deepStrictEqual(
          planned.conflicts.map(({ path }) => path),
          [path],
        );
        yield* apply(planned, decideAll(planned, "skip"));
        assert.strictEqual(yield* readFile(path), contents);
        const override = decideAll(planned, "override");
        const preview = yield* captured.resolve(override);
        yield* apply(planned, override);
        const updated = yield* readFile(path);
        assert.strictEqual(
          preview.files.find((file) => file.path === path)?.contents,
          updated,
        );
        assert.include(updated, "## Inspector");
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

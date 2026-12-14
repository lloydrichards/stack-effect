import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { assert } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Schema } from "effect";
import type { CommandResult } from "../harness";

const quotedFile = (relativePath: string) =>
  "'" +
  fileURLToPath(new URL(relativePath, import.meta.url)).replaceAll(
    "'",
    "'\\''",
  ) +
  "'";

const lintArgs = [
  quotedFile("../../../../node_modules/.bin/oxlint"),
  "--config",
  quotedFile("../../../../tools/oxlint/generated-catalog.json"),
  "--disable-nested-config",
  "--ignore-pattern",
  "'**/*.test.*'",
  "--ignore-pattern",
  "'**/*.spec.*'",
] as const;

const LintOutput = Schema.fromJsonString(
  Schema.Struct({
    number_of_files: Schema.Int,
    diagnostics: Schema.Array(
      Schema.Struct({
        code: Schema.optional(Schema.String),
        filename: Schema.String,
        message: Schema.String,
        severity: Schema.String,
        labels: Schema.Array(
          Schema.Struct({
            span: Schema.Struct({
              offset: Schema.Int,
              length: Schema.Int,
              line: Schema.Int,
            }),
          }),
        ),
      }),
    ),
  }),
);

type LintProject = {
  readonly dir: string;
  readonly exec: (
    ...args: ReadonlyArray<string>
  ) => Effect.Effect<CommandResult>;
};

export const lintGeneratedCatalog = Effect.fnUntraced(
  function* (project: LintProject) {
    const result = yield* project.exec(...lintArgs, "--format=json", ".");

    assert.oneOf(result.exitCode, [0, 1], result.stdout + result.stderr);

    const { diagnostics, number_of_files: fileCount } =
      yield* Schema.decodeEffect(LintOutput)(result.stdout);

    assert.isAbove(fileCount, 0, "Oxlint selected no generated source files");

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    // The generated project's own linter checks native and Effect TSGo directives.
    // Keep unused directives for this pass, including those that disable every rule.
    return yield* Effect.filter(diagnostics, (diagnostic) =>
      Effect.gen(function* () {
        const span = diagnostic.labels[0]?.span;

        if (
          span === undefined ||
          diagnostic.code !== undefined ||
          !diagnostic.message.startsWith("Unused oxlint-disable directive")
        ) {
          return true;
        }

        const bytes = yield* fs.readFile(
          path.resolve(project.dir, diagnostic.filename),
        );

        const comment = new TextDecoder().decode(
          bytes.subarray(span.offset, span.offset + span.length),
        );

        const ruleList = comment
          .split("--")[0]
          ?.match(
            /(?:oxlint|eslint)-disable(?:-next-line|-line)?[ \t]+([^\r\n*]+)/u,
          )?.[1]
          ?.trim();

        return !ruleList || /(?:^|[ ,])anti-slop(?:-effect)?\//u.test(ruleList);
      }),
    );
  },
  Effect.provide(NodeServices.layer),
  Effect.orDie,
);

export const expectGeneratedCatalogLintPasses = Effect.fnUntraced(function* (
  project: LintProject,
) {
  const diagnostics = yield* lintGeneratedCatalog(project);

  assert.isEmpty(
    diagnostics,
    Arr.join(
      Arr.map(
        diagnostics,
        ({ filename, labels, message, code }) =>
          `${filename}:${labels[0]?.span.line ?? 1} ${code ?? ""} ${message}`,
      ),
      "\n",
    ),
  );
});

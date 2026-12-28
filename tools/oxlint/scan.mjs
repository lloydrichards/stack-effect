import { resolve } from "node:path";
import { Schema } from "effect";
import { checksDirective } from "../../apps/cli/e2e/fixtures/catalog-directives.ts";

// For a mixed disable, Oxlint can highlight a single unused rule name.
// Directive-wide diagnostics include the full comment, including its reason.
export const checksCatalogSpan = (span) =>
  checksDirective(
    /^[\w@./-]+$/u.test(span) && !/^(?:oxlint|eslint)-disable/u.test(span)
      ? "// oxlint-disable-next-line " + span
      : span,
  );

const Report = Schema.fromJsonString(
  Schema.Struct({
    number_of_files: Schema.Int,
    diagnostics: Schema.Array(
      Schema.Struct({
        filename: Schema.String,
        code: Schema.optional(Schema.String),
        message: Schema.String,
        severity: Schema.String,
        labels: Schema.NonEmptyArray(
          Schema.Struct({
            span: Schema.Struct({
              line: Schema.Int,
              column: Schema.Int,
              offset: Schema.Int,
              length: Schema.Int,
            }),
          }),
        ),
      }),
    ),
  }),
);

export const decodeReport = (result, expected) => {
  if (![0, 1].includes(result.exitCode))
    throw new Error("Oxlint failed to run.");

  const report = Schema.decodeUnknownSync(Report)(result.stdout.toString());

  if (
    !report.number_of_files ||
    report.number_of_files !== expected ||
    (result.exitCode === 1 && !report.diagnostics.length)
  ) {
    throw new Error(
      `Incomplete scan. Expected ${expected} files, checked ${report.number_of_files}.`,
    );
  }

  return report.diagnostics.map(
    ({ code, filename, severity, labels, message }) => ({
      filename,
      severity,
      message,
      ...labels[0].span,
      rule: code?.replace(/^([^()]+)\(([^()]+)\)$/u, "$1/$2"),
    }),
  );
};

export const scan = (files, catalogRoot) => {
  if (!files.length) throw new Error("No source files selected.");

  const result = Bun.spawnSync(
    [
      resolve(import.meta.dir, "../../node_modules/.bin/oxlint"),
      "--format=json",
      "--disable-nested-config",
      "--no-ignore",
      "-c",
      resolve(
        import.meta.dir,
        catalogRoot ? "generated-catalog.json" : "audit.json",
      ),
      "--",
      ...files,
    ],
    {
      cwd: catalogRoot,
      stderr: "inherit",
      env: { ...Bun.env, ANTI_SLOP_MODE: "all" },
    },
  );

  const diagnostics = decodeReport(result, files.length);
  const targets = new Set(files);

  for (const row of diagnostics) {
    if (
      (!catalogRoot && !row.rule) ||
      !targets.has(row.filename) ||
      row.severity !== "error"
    )
      throw new Error(
        `Unexpected diagnostic in ${row.filename}: ${row.message}`,
      );
  }

  return diagnostics;
};

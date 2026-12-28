import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Schema } from "effect";
import { checksDirective } from "../../apps/cli/e2e/fixtures/catalog-directives.ts";
import { scan } from "./scan.mjs";
import { catalogKeyIssues, serviceKeys } from "./service-keys.mjs";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    root: { type: "string", default: "workspace/catalog-built" },
    json: { type: "boolean" },
  },
});

const root = resolve(values.root);

const Manifest = Schema.fromJsonString(
  Schema.Struct({
    command: Schema.Literal("stack-effect catalog workspace reset"),
    files: Schema.NonEmptyArray(
      Schema.Struct({
        path: Schema.String,
        contributors: Schema.NonEmptyArray(
          Schema.Struct({
            targetKey: Schema.String,
            moduleId: Schema.optional(Schema.String),
          }),
        ),
      }),
    ),
  }),
);

const manifest = Schema.decodeSync(Manifest)(
  readFileSync(resolve(root, ".catalog-build-manifest.json"), "utf8"),
);

const owners = new Map(
  manifest.files.map(({ path, contributors }) => [
    path,
    [...new Set(contributors.map((c) => c.moduleId ?? c.targetKey))],
  ]),
);

const production = (path) =>
  /\.[cm]?[jt]sx?$/u.test(path) && !/\.(test|spec)\.[^/]+$/u.test(path);

// Include files added during Finalize, even if they have no manifest entry.
const paths = new Set(
  execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
  }).split("\0"),
);

const files = [...paths].filter(production);

const selected = new Set(files);

for (const path of owners.keys()) {
  if (production(path) && !selected.has(path))
    throw new Error("Missing generated source " + path);
}

const relevant = ({ filename, rule, message, offset, length }) => {
  if (rule || !message.startsWith("Unused oxlint-disable directive"))
    return true;

  const bytes = readFileSync(resolve(root, filename));

  return checksDirective(bytes.subarray(offset, offset + length).toString());
};

const keys = files.flatMap((path) =>
  serviceKeys(path, readFileSync(resolve(root, path), "utf8")),
);

const attributed = (row) => ({
  ...row,
  contributors: owners.get(row.filename) ?? ["unattributed"],
});

const findings = [
  ...scan(files, root).filter(relevant),
  ...catalogKeyIssues(keys, paths).map((issue) => ({
    ...issue,
    ...(issue.first && { first: attributed(issue.first) }),
    severity: "error",
    rule: "catalog/context-key",
  })),
].map(attributed);

const write = (line) => process.stdout.write(line + "\n");

if (values.json) {
  write(
    JSON.stringify({ files: files.length, total: findings.length, findings }),
  );
} else {
  for (const row of findings)
    write(
      `${row.filename}:${row.line}:${row.column} [${row.contributors.join(", ")}] ${row.rule ?? ""} ${row.message}`,
    );

  write(
    `Checked ${files.length} generated files, ${findings.length} findings.`,
  );
}

if (findings.length) process.exitCode = 1;

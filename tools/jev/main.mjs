import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDiff } from "../oxlint/anti-slop/modes/changed.ts";
import { eligible, questions, review, selectRules } from "./review.mjs";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    base: { type: "string", default: Bun.env.ANTI_SLOP_BASE || "HEAD" },
    head: { type: "string" },
    file: { type: "string" },
    rule: { type: "string" },
    scores: { type: "string" },
    json: { type: "boolean" },
  },
});

const git = (...args) =>
  execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });

const commit = (ref) =>
  git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").trim();

const head = values.head ? commit(values.head) : undefined;
const base = git("merge-base", commit(values.base), head ?? "HEAD").trim();
const roots = ["apps", "packages", "catalogs"];

const changes = parseDiff(
  git(
    "diff",
    "--no-ext-diff",
    "--no-textconv",
    "--no-color",
    "--no-renames",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    "--diff-filter=AM",
    "-U0",
    base,
    ...(head ? [head] : []),
    "--",
    ...roots,
  ),
);

if (!head) {
  for (const path of git(
    "ls-files",
    "-z",
    "--others",
    "--exclude-standard",
    "--",
    ...roots,
  ).split("\0")) {
    if (path) changes.set(path, "all");
  }
}

const read = (path) => {
  if (head) return git("show", head + ":" + path);

  if (realpathSync(path) !== resolve(path))
    throw new Error("Cannot review a symlink " + path);

  return readFileSync(path, "utf8");
};

const selected = selectRules(values.rule);
const batch = [];

for (const [path, lines] of changes) {
  if (!eligible(path) || (values.file && values.file !== path)) continue;
  batch.push(...questions(path, read(path), lines, selected));
}

if (values.file && !batch.length)
  throw new Error("No matching questions for " + values.file);

const answers = values.scores
  ? JSON.parse(readFileSync(values.scores, "utf8"))
  : [];

const report = review(batch, answers);

if (values.json) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
else {
  process.stdout.write(
    `JEV advisory — ${report.answered}/${report.total} answered, ${report.findings.length} warnings, ${report.unanswered.length} unanswered.\n`,
  );

  for (const q of [...report.findings, ...report.unanswered]) {
    const label = q.severity ? "warning " + q.probability : "unanswered";
    process.stdout.write(
      `${q.path}:${q.line} [${q.scope}] ${label} ${q.rule} — ${q.question}\n`,
    );
  }
}

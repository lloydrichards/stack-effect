import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDiff } from "../oxlint/anti-slop/modes/changed.ts";
import { automatic, manifest } from "./automatic.mjs";
import { eligible, questions, review, selectRules } from "./review.mjs";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    base: { type: "string", default: Bun.env.ANTI_SLOP_BASE || "HEAD" },
    head: { type: "string" },
    file: { type: "string" },
    rule: { type: "string" },
    scores: { type: "string" },
    automatic: { type: "boolean" },
    send: { type: "boolean" },
    approved: { type: "string" },
    cache: { type: "string" },
    json: { type: "boolean" },
  },
});

if (
  values.automatic &&
  (!values.head || !values.json || values.file || values.rule || values.scores)
)
  throw new Error(
    "Use --automatic with --head and --json for the complete PR.",
  );

if (
  (values.send || values.approved || values.cache) &&
  !(values.automatic && values.send && values.approved)
)
  throw new Error(
    "Paid reviews require --automatic --send --approved <manifest-file>.",
  );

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
    "--diff-filter=AMT",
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
  if (head) {
    const entry = git(
      "--literal-pathspecs",
      "ls-tree",
      "--format=%(objectmode) %(objectname)",
      head,
      "--",
      path,
    );

    const blob = /^100(?:644|755) ([a-f0-9]{40})\n$/u.exec(entry)?.[1];

    if (!blob) throw new Error("[JEV:blob] Expected a regular Git file.");

    return { blob, text: git("cat-file", "blob", blob) };
  }

  if (realpathSync(path) !== resolve(path))
    throw new Error("Cannot review a symlink " + path);

  return { text: readFileSync(path, "utf8") };
};

const selected = selectRules(values.rule);
const files = [];

for (const [path, lines] of changes) {
  if (!eligible(path) || (values.file && values.file !== path)) continue;
  const { blob, text } = read(path);
  const nested = values.automatic ? {} : undefined;

  if (values.automatic && text.length > 64000)
    throw new Error("[JEV:size] File exceeds 64,000 characters.");
  const batch = questions(path, text, lines, selected, nested);

  if (!batch.length) continue;

  if (values.automatic && batch.length > 400)
    throw new Error("[JEV:size] File exceeds 400 questions.");

  const digest = new Bun.CryptoHasher("sha256")
    .update(JSON.stringify([blob, batch.map((q) => q.id)]))
    .digest("hex");

  files.push({ path, blob, digest, batch, text, nested });
}

if (values.automatic) {
  const result = values.send
    ? JSON.stringify(
        await automatic(
          files,
          {
            approved: readFileSync(values.approved, "utf8").trim(),
            cache: values.cache,
          },
          { key: Bun.env.OPENAI_API_KEY, fetch },
        ),
      )
    : manifest(files);

  process.stdout.write(result + "\n");
} else {
  const batch = files.flatMap((file) => file.batch);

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
}

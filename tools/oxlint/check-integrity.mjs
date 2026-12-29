import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  fallowIssues,
  lintIssues,
  scriptIssues,
  typeIssues,
  typeProject,
  workspaceManifest,
} from "./integrity.mjs";
import { serviceKeys, serviceKeyIssues } from "./service-keys.mjs";
import { files as sources } from "./sources.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const base = git(
  "merge-base",
  "--",
  Bun.env.ANTI_SLOP_BASE || "HEAD",
  "HEAD",
).trim();

const files = new Set(git("ls-tree", "-rz", "--name-only", base).split("\0"));

const isManifest = workspaceManifest(
  JSON.parse(git("show", base + ":package.json")),
);

const profiles = new Set([
  ".oxlintrc.json",
  "tools/oxlint/anti-slop.json",
  "tools/oxlint/audit.json",
  "tools/oxlint/generated-catalog.json",
]);

const compare = (path) => {
  if (profiles.has(path)) return lintIssues;

  if (typeProject(path)) return typeIssues;

  if (path === ".fallowrc.json") return fallowIssues;

  if (isManifest(path)) return scriptIssues;
};

for (const path of files) {
  const check = compare(path);

  if (!check) continue;

  const parse = check === typeIssues ? Bun.JSONC.parse : JSON.parse;
  const before = parse(git("show", base + ":" + path));
  const after = parse(readFileSync(path, "utf8"));

  for (const issue of check(before, after, path)) {
    process.stderr.write(`${path}: ${issue} since ${base}.\n`);
    process.exitCode = 1;
  }
}

const current = [];
const previous = [];

for (const path of sources) {
  if (!/^(?:apps|packages|catalogs)\/[^/]+\/(?:app|src|scripts)\//u.test(path))
    continue;

  const keys = serviceKeys(path, readFileSync(path, "utf8"));

  if (!keys.length) continue;
  current.push(...keys);

  if (files.has(path))
    previous.push(...serviceKeys(path, git("show", base + ":" + path)));
}

for (const issue of serviceKeyIssues(current, previous)) {
  process.stderr.write(
    `${issue.filename}:${issue.line}:${issue.column} ${issue.message}\n`,
  );
  process.exitCode = 1;
}

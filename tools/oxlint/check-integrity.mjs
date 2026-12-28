import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  fallowIssues,
  lintIssues,
  scriptIssues,
  typeIssues,
} from "./integrity.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const base = git(
  "merge-base",
  "--",
  Bun.env.ANTI_SLOP_BASE || "HEAD",
  "HEAD",
).trim();

const files = git("ls-tree", "-rz", "--name-only", base).split("\0");

const profiles = new Set([
  ".oxlintrc.json",
  "tools/oxlint/anti-slop.json",
  "tools/oxlint/audit.json",
  "tools/oxlint/generated-catalog.json",
]);

const compare = (path) => {
  if (profiles.has(path)) return lintIssues;

  if (path === "packages/config-typescript/base.json") return typeIssues;

  if (path === ".fallowrc.json") return fallowIssues;

  if (
    !/^(?:(?:packages|apps|catalogs|tools)\/[^/]+\/)?(?:package|tsconfig)\.json$/u.test(
      path,
    )
  )
    return;

  return path.endsWith("package.json") ? scriptIssues : typeIssues;
};

for (const path of files) {
  const check = compare(path);

  if (!check) continue;

  const before = JSON.parse(git("show", base + ":" + path));
  const after = JSON.parse(readFileSync(path, "utf8"));

  for (const issue of check(before, after)) {
    process.stderr.write(`${path}: ${issue} since ${base}.\n`);
    process.exitCode = 1;
  }
}

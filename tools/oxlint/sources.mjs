import { existsSync } from "node:fs";
import config from "../../.oxlintrc.json";

const ignored = config.ignorePatterns.map((pattern) => new Bun.Glob(pattern));

const git = Bun.spawnSync(
  ["git", "ls-files", "-co", "--exclude-standard", "-z"],
  { stderr: "inherit" },
);

if (!git.success) throw new Error("Failed to enumerate repository files.");

const paths = new Set(git.stdout.toString().split("\0"));

export const files = [...paths].filter(
  (path) =>
    /\.[cm]?[jt]sx?$/u.test(path) &&
    !ignored.some((pattern) => pattern.match(path)) &&
    existsSync(path),
);

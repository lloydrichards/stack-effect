import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

const { cwd, tool_input } = await Bun.stdin.json();
const root = resolve(import.meta.dir, "..");
const files = new Set();

for (const match of tool_input.command.matchAll(
  /^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm,
)) {
  const path = resolve(cwd, match[1]);
  const name = relative(root, path);
  if (isAbsolute(name) || name.startsWith(`..${sep}`)) continue;
  if (/\.[cm]?[jt]sx?$/i.test(name) && existsSync(path)) files.add(name);
}

if (files.size > 0) {
  const lint = Bun.spawnSync(
    [
      process.execPath,
      "run",
      "oxlint",
      "--threads=1",
      "--type-aware",
      "--disable-nested-config",
      "--no-error-on-unmatched-pattern",
      "--",
      ...files,
    ],
    {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (!lint.success) {
    process.stderr.write(lint.stdout);
    process.stderr.write(lint.stderr);
    process.exit(2);
  }
}

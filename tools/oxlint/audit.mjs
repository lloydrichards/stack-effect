import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { Order } from "effect";
import config from "../../.oxlintrc.json";
import profile from "./anti-slop.json";
import { scan } from "./scan.mjs";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    rule: { type: "string" },
    area: { type: "string" },
    list: { type: "boolean" },
    json: { type: "boolean" },
  },
});

const ignored = config.ignorePatterns.map((pattern) => new Bun.Glob(pattern));

const git = Bun.spawnSync(
  ["git", "ls-files", "-co", "--exclude-standard", "-z"],
  { stderr: "inherit" },
);

if (!git.success) throw new Error("Failed to enumerate repository files.");

const paths = new Set(git.stdout.toString().split("\0"));

const files = [...paths].filter(
  (path) =>
    /\.[cm]?[jt]sx?$/u.test(path) &&
    !ignored.some((pattern) => pattern.match(path)) &&
    existsSync(path),
);

const owner = (path) => {
  const [group, workspace, folder] = path.split("/");

  if (group === "tools") return "tools";

  if (!workspace || group === ".changeset") return "root";

  if (!["packages", "apps", "catalogs"].includes(group))
    throw new Error(`Unclassified source: ${path}`);

  const name = group === "catalogs" ? "catalogs/" + workspace : workspace;

  if (["test", "e2e", "stories"].includes(folder)) return name + "-" + folder;

  if (["src", "app"].includes(folder)) return name;

  return "tools";
};

const select = (filter, items) => {
  if (filter === undefined) return items;

  if (!items.includes(filter))
    throw new Error(
      `Unknown filter ${filter}. Choose from ${items.join(", ")}.`,
    );

  return [filter];
};

const areas = select(
  values.area,
  [...new Set(files.map(owner))].sort(Order.String),
);

const rules = select(values.rule, Object.keys(profile.rules));
const targets = files.filter((file) => areas.includes(owner(file)));

const counts = Object.fromEntries(
  rules.map((rule) => [
    rule,
    Object.fromEntries(areas.map((area) => [area, 0])),
  ]),
);

const findings = scan(targets)
  .filter((row) => rules.includes(row.rule))
  .map((row) => ({ ...row, area: owner(row.filename) }));

for (const row of findings) counts[row.rule][row.area]++;

const write = (line) => process.stdout.write(line + "\n");

if (values.json) {
  write(
    JSON.stringify({
      files: targets.length,
      total: findings.length,
      counts,
      findings,
    }),
  );
} else {
  write(
    `${targets.length} files, ${rules.length} rules, ${findings.length} findings`,
  );

  for (const rule of rules) {
    const summary = areas
      .filter((area) => counts[rule][area])
      .map((area) => area + "=" + counts[rule][area]);

    write(rule + "  " + (summary.join(" ") || "0"));
  }

  if (values.list) {
    for (const row of findings)
      write(
        `${row.filename}:${row.line}:${row.column} ${row.rule} ${row.message}`,
      );
  }
}

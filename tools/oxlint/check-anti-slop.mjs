import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as Order from "effect/Order";

const baselinePath = new URL("./anti-slop-baseline.json", import.meta.url);

const baseline = new Map(
  Object.entries(JSON.parse(readFileSync(baselinePath, "utf8"))),
);

const result = Bun.spawnSync(
  ["oxlint", "--config", ".oxlintrc.anti-slop.json", "--format", "json", "."],
  { stderr: "inherit" },
);

if (result.exitCode !== 0 && result.exitCode !== 1) {
  process.exit(result.exitCode || 1);
}

const { diagnostics } = JSON.parse(result.stdout.toString());

if (result.exitCode === 1 && diagnostics.length === 0) {
  throw new Error("Oxlint failed without reporting diagnostics.");
}

const sources = new Map();
const retained = new Map();
let hasNewFindings = false;

const linesAt = (source, { offset, length }) => {
  // Oxlint reports byte offsets. Keep the whole reported lines so line shifts stay valid.
  const start = offset === 0 ? 0 : source.lastIndexOf(10, offset - 1) + 1;
  const end = source.indexOf(10, offset + Math.max(0, length - 1));

  return source
    .subarray(start, end === -1 ? source.length : end)
    .toString()
    .replace(/\r(?=\n|$)/g, "");
};

for (const { code, filename, labels, message } of diagnostics) {
  const path = filename?.replaceAll("\\", "/");
  const span = labels?.[0]?.span;
  const remaining = baseline.get(path);

  if (remaining?.length && code && span) {
    if (!sources.has(path)) sources.set(path, readFileSync(path));
    const lines = labels.map((label) => linesAt(sources.get(path), label.span));

    const hash = createHash("sha256")
      .update(JSON.stringify([message, lines]))
      .digest("hex")
      .slice(0, 16);

    const key = `${code} ${hash}`;
    const index = remaining.indexOf(key);

    if (index !== -1) {
      remaining.splice(index, 1);

      if (!retained.has(path)) retained.set(path, []);
      retained.get(path).push(key);
      continue;
    }
  }

  hasNewFindings = true;
  const location = span ? `:${span.line}:${span.column}` : "";
  process.stderr.write(
    `${path ?? "Oxlint"}${location}: ${code ? `${code} ` : ""}${message}\n`,
  );
}

if (hasNewFindings) process.exit(1);

const staleCount = Array.from(baseline.values()).reduce(
  (total, entries) => total + entries.length,
  0,
);

if (staleCount > 0) {
  if (!process.argv.includes("--prune")) {
    process.stderr.write(
      `The anti-slop baseline has ${staleCount} stale entries. Run bun run lint:anti-slop --prune.\n`,
    );
    process.exit(1);
  }

  const entries = [...retained.keys()]
    .sort(Order.String)
    .map((path) => [path, retained.get(path).sort(Order.String)]);

  writeFileSync(
    baselinePath,
    `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`,
  );
  process.stdout.write(
    `Removed ${staleCount} stale anti-slop baseline entries.\n`,
  );
}

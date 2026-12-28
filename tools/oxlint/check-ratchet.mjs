import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Order } from "effect";
import { checkAdvisory } from "../jev/check-examples.mjs";
import profile from "./anti-slop.json";
import { parseDiff, overlaps } from "./anti-slop/modes/changed.ts";
import { checkInternalExports } from "./check-internal-exports.mjs";
import examples from "./examples.json";
import { checksCatalogSpan, scan, decodeReport } from "./scan.mjs";

assert.ok(checksCatalogSpan("// oxlint-disable-next-line"));

assert.ok(!checksCatalogSpan("no-var"));

assert.ok(checksCatalogSpan("anti-slop-effect/no-manual-tag-comparison"));

assert.ok(
  checksCatalogSpan(
    "// eslint-disable-line no-var, anti-slop-effect/no-manual-tag-comparison -- stale",
  ),
);

assert.ok(
  !checksCatalogSpan(
    "// oxlint-disable-next-line effecttsgo/global-json -- native",
  ),
);

checkAdvisory();

const registered = [];

for (const { name, specifier } of profile.jsPlugins) {
  const { default: plugin } = await import(
    new URL(specifier, import.meta.url).href
  );

  registered.push(...Object.keys(plugin.rules).map((id) => name + "/" + id));
}

assert.deepEqual(
  registered.sort(Order.String),
  Object.keys(profile.rules).sort(Order.String),
);

assert.deepEqual(Object.keys(examples).sort(Order.String), registered);

const dir = mkdtempSync(join(tmpdir(), "stack-lint-rules-"));

try {
  const probes = registered.flatMap((rule, index) => {
    const pair = examples[rule];
    assert.ok(pair.length >= 2 && pair.length % 2 === 0, rule);

    return pair.map((source, i) => {
      const filename = join(dir, `probe-${index}-${i}.ts`);
      writeFileSync(filename, source);

      return { rule, filename, bad: i % 2 === 0 };
    });
  });

  const rows = scan(probes.map((probe) => probe.filename));

  for (const { rule, filename, bad } of probes) {
    const hits = rows.filter(
      (row) => row.rule === rule && row.filename === filename,
    );

    assert.equal(hits.length, bad ? 1 : 0, rule);

    if (bad) assert.ok(hits[0].line > 0, rule);
  }

  checkInternalExports(dir);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const changes = parseDiff(
  "diff --git a/file b/file\n+++ b/file\n@@ -1 +4,2 @@\n+++ example\n@@ -9 +10,0 @@",
).get("file");

assert.ok(overlaps(changes, 2, 4));

assert.ok(overlaps(changes, 11, 11));

assert.ok(!overlaps(changes, 6, 9));

assert.throws(() =>
  decodeReport(
    { exitCode: 0, stdout: '{"number_of_files":0,"diagnostics":[]}' },
    1,
  ),
);

assert.throws(() =>
  decodeReport(
    { exitCode: 1, stdout: '{"number_of_files":1,"diagnostics":[]}' },
    1,
  ),
);

assert.throws(() => decodeReport({ exitCode: 0, stdout: "garbage" }, 1));

process.stdout.write(
  `Verified ${registered.length} shared lint rules and internal exports.\n`,
);

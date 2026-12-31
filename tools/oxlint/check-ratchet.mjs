import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Order } from "effect";
import {
  checksDirective,
  isUnusedDirective,
} from "../../apps/cli/e2e/fixtures/catalog-directives.ts";
import { checkAdvisory } from "../jev/check-examples.mjs";
import profile from "./anti-slop.json";
import { parseDiff, overlaps } from "./anti-slop/modes/changed.ts";
import { checkInternalExports } from "./check-internal-exports.mjs";
import { checkNative } from "./check-native.mjs";
import examples from "./examples.json";
import { scan, decodeReport } from "./scan.mjs";

assert.ok(checksDirective("// oxlint-disable-next-line"));

assert.ok(checksDirective("anti-slop-effect/no-manual-tag-comparison"));

assert.ok(
  checksDirective(
    "// eslint-disable-line no-var, anti-slop-effect/no-manual-tag-comparison -- stale",
  ),
);

assert.ok(
  !checksDirective(
    "// oxlint-disable-next-line effecttsgo/global-json -- native",
  ),
);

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
  await checkAdvisory(dir);
  mkdirSync(join(dir, "src"));

  const probes = registered.flatMap((rule, index) => {
    const pair = examples[rule];
    assert.ok(pair.length >= 2 && pair.length % 2 === 0, rule);

    return pair.map((source, i) => {
      const filename = join(dir, "src", `probe-${index}-${i}.ts`);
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

  for (const name of ["oxlint", "eslint"]) {
    const source = Buffer.from(
      `// ${name}-disable-next-line no-var, anti-slop-effect/no-manual-tag-comparison -- legacy\nconst ready = item._tag === "Ready";`,
    );

    writeFileSync(join(dir, "mixed.ts"), source);
    const findings = scan(["mixed.ts"], dir);
    assert.equal(findings.length, 1);
    const [row] = findings;
    assert.ok(isUnusedDirective(row.rule, row.message));
    const span = source.subarray(row.offset, row.offset + row.length);

    assert.ok(!checksDirective(span.toString()));
  }

  // A package named src should only flag the application, even when lint
  // starts inside the application's source directory.
  const checkout = join(dir, "project", "src");
  const app = join(checkout, "app");
  const runner = 'import { it } from "vitest";';
  mkdirSync(app, { recursive: true });
  writeFileSync(join(checkout, "package.json"), "{}");
  writeFileSync(join(checkout, "tool.ts"), runner);
  writeFileSync(join(app, "runner.ts"), runner);
  writeFileSync(join(app, "runner.test.ts"), runner);

  assert.deepEqual(scan(["tool.ts"], checkout), []);

  assert.deepEqual(
    scan(["runner.ts", "runner.test.ts"], app).map(({ filename, rule }) => [
      filename,
      rule,
    ]),
    [["runner.ts", "anti-slop-effect/no-test-code-in-src"]],
  );

  checkNative(dir);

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
  `Verified ${registered.length} shared lint rules, native checks and internal exports.\n`,
);

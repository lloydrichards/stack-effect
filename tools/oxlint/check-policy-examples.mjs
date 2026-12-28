import assert from "node:assert/strict";
import { violations } from "./directives.mjs";
import {
  fallowIssues,
  lintIssues,
  scriptIssues,
  typeIssues,
} from "./integrity.mjs";

const initial = {
  extends: ["preset"],
  jsPlugins: [{ name: "local", specifier: "./local.ts" }],
  rules: { a: "error", b: ["error", { limit: 2 }] },
  options: { denyWarnings: true },
  overrides: [
    { files: ["apps/**"], rules: { c: ["error", { mode: "changed" }] } },
  ],
};

const full = {
  ...initial,
  overrides: [{ files: ["apps/**"], rules: { c: "error" } }],
};

for (const patch of [
  { extends: [] },
  { jsPlugins: [] },
  { rules: {} },
  { rules: { ...initial.rules, a: "warn" } },
  { rules: { ...initial.rules, b: ["error", { limit: 3 }] } },
  { ignorePatterns: ["apps/**"] },
  { options: { denyWarnings: false } },
  { overrides: [] },
  { overrides: [...initial.overrides, { files: ["*"], rules: { a: "off" } }] },
])
  assert.ok(lintIssues(initial, { ...initial, ...patch }).length);

assert.deepEqual(lintIssues(initial, full), []);

assert.ok(lintIssues(full, initial).length);

assert.deepEqual(
  lintIssues(initial, { ...initial, rules: { ...initial.rules, d: "error" } }),
  [],
);

assert.ok(
  scriptIssues(
    { scripts: { check: "bun run lint && tsc" } },
    { scripts: { check: "tsc" } },
  ).length,
);

assert.ok(
  typeIssues(
    { compilerOptions: { strict: true } },
    { compilerOptions: { strict: false } },
  ).length,
);

assert.ok(
  typeIssues({ include: ["src", "test"] }, { include: ["src"] }).length,
);

for (const source of [
  "// oxlint-disable",
  "/* eslint-disable-line no-var */",
  "// oxlint-disable-next-line -- blanket",
  "// @ts-ignore",
  "// @ts-expect-error",
]) {
  assert.equal(violations("example.ts", source).length, 1, source);
}

for (const source of [
  'const text = "// oxlint-disable";',
  "// @ts-expect-error Invalid API argument",
  "// oxlint-disable-next-line no-var -- Test legacy input.",
  "/* eslint-disable-line a/b, c/d -- Type fixtures. */",
]) {
  assert.deepEqual(violations("example.ts", source), []);
}

assert.ok(fallowIssues({}, { production: { ignore: ["**"] } }).length);

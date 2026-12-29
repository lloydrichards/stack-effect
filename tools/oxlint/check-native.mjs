import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { decodeReport } from "./scan.mjs";

// Run the real config so plugin aliases, categories and overrides all apply.
const unsafeAssignment =
  "declare const value: any; export const name: string = value;";

/** @type {Array<[rule: string, folder: string, bad: string, good: string, goodFolder?: string]>} */
const probes = [
  [
    "typescript/no-unsafe-assignment",
    "packages/demo/src",
    unsafeAssignment,
    unsafeAssignment,
    "packages/demo/test",
  ],
  [
    "eslint/no-unused-vars",
    "packages/demo/src",
    "const unused = 1;",
    "const _unused = 1;",
  ],
  [
    "import/no-mutable-exports",
    "packages/demo/src",
    "export let mode = 1;",
    "export const mode = 1;",
  ],
  [
    "import/no-commonjs",
    "apps/demo/src",
    "module.exports = 42;",
    "export const answer = 42;",
  ],
  [
    "import/no-dynamic-require",
    "apps/demo/src",
    "export const load = (name: string) => require(name);",
    "export const load = (name: string) => import(name);",
  ],
  [
    "oxc/no-const-enum",
    "packages/demo/src",
    "export const enum State { Ready }",
    'export type State = "ready" | "pending";',
  ],
  [
    "import/no-cycle",
    "packages/demo/src",
    'import { read } from "./cycle"; export const load = () => read();',
    "export const load = () => 1;",
  ],
  [
    "vitest/no-identical-title",
    "packages/demo/test",
    'it("uses a default", () => {});\nit("uses a default", () => {});',
    'it("uses a default", () => {});\nit("keeps a value", () => {});',
  ],
  [
    "vitest/no-duplicate-hooks",
    "apps/cli/e2e",
    "beforeEach(prepare);\nbeforeEach(reset);",
    "beforeEach(prepare);\nafterEach(reset);",
  ],
  [
    "vitest/no-import-node-test",
    "apps/cli/test",
    'import { it } from "node:test";',
    'import { it } from "@effect/vitest";',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { it } from "@effect/vitest";\n\nit.effect("reads", run);\n\nit.effect("reads", run);',
    'import { it } from "@effect/vitest";\n\nit.effect("reads", run);\n\nit.effect("writes", run);',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { it as check } from "@effect/vitest";\n\ncheck.effect.prop("reads", args, run);\n\ncheck.live(`reads`, run);',
    'import { it as check } from "@effect/vitest";\n\ncheck.live("writes", run);\n\nexport const register = (check) => { check.effect("reads", run); check.live("reads", run); };',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", (test) => { test.effect("reads", run); test.effect("reads", run); });',
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", (test) => test.effect("reads", run));\n\nlayer(L)("cache", (test) => test.effect("reads", run));',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { layer } from "@effect/vitest";\n\nlayer(L)(it => it.effect("reads", run));\n\nlayer(M)(it => it.effect("reads", run));',
    'import { layer } from "@effect/vitest";\n\nlayer(L)(it => it.effect("reads", run));\n\nlayer(M)("cache", it => it.effect("reads", run));',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { it, layer } from "@effect/vitest";\n\nit.effect("reads", run);\n\nlayer(L)(check => check.effect("reads", run));',
    'import { it, layer } from "@effect/vitest";\n\nif (flag) it.effect("reads", run); else layer(L)(check => check.effect("reads", run));',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", ({ effect }) => { effect("reads", run); effect.skip("reads", run); });',
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", ({ effect }) => effect("reads", run));\n\nlayer(L)("cache", ({ effect }) => effect("reads", run));',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", ({ effect: check, layer: nested }) => { check("reads", run); nested(M)(({ effect }) => effect("reads", run)); });',
    'import { layer } from "@effect/vitest";\n\nlayer(L)("db", ({ effect: check }) => { check("reads", run); function other(check) { check("reads", run); } });',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import * as V from "@effect/vitest";\n\nV.it("reads", run);\n\nV.it.effect("reads", run);',
    'import * as V from "@effect/vitest";\n\nV.describe("db", () => V.it.effect("reads", run));\n\nV.describe("cache", () => V.it.effect("reads", run));',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { effect as check, live } from "@effect/vitest";\n\ncheck.skipIf(flag)("reads", run);\n\nlive("reads", run);',
    'import { effect as check, live } from "@effect/vitest";\n\ncheck.each(db)("reads %s", run);\n\nlive.each(cache)("reads %s", run);',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { effect } from "@effect/vitest";\nimport { test as check } from "vitest";\n\ncheck("reads", run);\n\neffect("reads", run);',
    'import { effect } from "@effect/vitest";\nimport { test as check } from "vitest";\n\nif (flag) check("reads", run); else effect("reads", run);',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { it } from "@effect/vitest";\n\nif (flag) { it.effect("reads", run); it.live("reads", run); }',
    'import { it } from "@effect/vitest";\n\nif (flag) { it.effect("reads", run); } else { it.live("reads", run); }',
  ],
  [
    "layout/no-duplicate-effect-test-title",
    "packages/demo/test",
    'import { live } from "@effect/vitest";\nimport * as V from "vitest";\n\nlive("reads", run);\n\nif (flag) V.it("reads", run);',
    'import { live } from "@effect/vitest";\nimport * as V from "vitest";\n\nflag ? live("reads", run) : V.it("reads", run);',
  ],
  [
    "effecttsgo/instance-of-schema",
    "packages/demo/src",
    'import { Schema } from "effect"; class Item extends Schema.Class<Item>("Item")({ label: Schema.String }) {} export const isItem = (v: unknown) => v instanceof Item;',
    'import { Schema } from "effect"; class Item extends Schema.Class<Item>("Item")({ label: Schema.String }) {} export const isItem = (v: unknown) => Schema.is(Item)(v);',
  ],
  [
    "effecttsgo/map-map-error-to-map-both",
    "packages/demo/src",
    'import { Effect } from "effect";\n\ndeclare const read: Effect.Effect<number, Error>;\n\nexport const mapped = read.pipe(Effect.map(n => n + 1), Effect.mapError(error => error.message));',
    'import { Effect } from "effect";\n\ndeclare const read: Effect.Effect<number, Error>;\n\nexport const mapped = read.pipe(Effect.mapBoth({ onSuccess: n => n + 1, onFailure: error => error.message }));',
  ],
  [
    "eslint/require-yield",
    "packages/demo/src",
    'import { Effect } from "effect";\n\nexport const clear = Effect.fnUntraced(function* () { return ""; });',
    'import { Effect } from "effect";\n\nexport const clear = () => Effect.succeed("");',
  ],
  [
    "eslint/no-loop-func",
    "packages/demo/src",
    "export const readers = []; for (var i = 0; i < 3; i++) readers.push(() => i);",
    "export const readers = []; for (let i = 0; i < 3; i++) readers.push(() => i);",
  ],
  [
    "unicorn/no-array-reverse",
    "packages/demo/src",
    "export const newest = (items: number[]) => items.reverse();",
    "export const newest = (items: number[]) => items.toReversed();",
  ],
  [
    "layout/no-create-require",
    "packages/demo/src",
    'import { createRequire as make } from "node:module"; export const load = make(import.meta.url);',
    'import { createRequire } from "./local"; export const load = createRequire(import.meta.url);',
  ],
  [
    "layout/no-create-require",
    "packages/demo/src",
    'import * as M from "module"; export const load = M.createRequire(import.meta.url);',
    'import * as M from "module"; export function load(M) { return M.createRequire(import.meta.url); }',
  ],
  [
    "layout/no-create-require",
    "packages/demo/src",
    'import * as M from "node:module"; const {createRequire: load} = M;',
    'import * as M from "node:module"; export function read(M) { const {createRequire} = M; return createRequire; }',
  ],
];

export const checkNative = (dir) => {
  const root = resolve(import.meta.dir, "../..");
  symlinkSync(
    join(root, "node_modules"),
    join(dir, "node_modules"),
    "junction",
  );
  // Override globs are relative to the config's directory.
  copyFileSync(join(root, ".oxlintrc.json"), join(dir, ".oxlintrc.json"));
  symlinkSync(join(root, "tools"), join(dir, "tools"), "junction");
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ESNext",
        module: "ESNext",
        moduleResolution: "Bundler",
        types: [],
        skipLibCheck: true,
        moduleDetection: "force",
      },
      include: ["apps", "packages", "catalogs"],
    }),
  );

  const inputs = probes.flatMap(([rule, folder, bad, good, goodDir], index) =>
    [bad, good].map((source, i) => {
      const base = i === 0 ? folder : (goodDir ?? folder);
      const path = join(base, `example-${index}-${i}.ts`);
      const file = join(dir, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);

      if (rule === "import/no-cycle" && i === 0) {
        writeFileSync(
          join(dirname(file), "cycle.ts"),
          `import { load } from "./example-${index}-0";\n\nexport const read = (): number => load();`,
        );
      }

      return { path, rule, bad: i === 0 };
    }),
  );

  const result = Bun.spawnSync(
    [
      join(root, "node_modules/.bin/oxlint"),
      "--format=json",
      "--threads=1",
      "--type-aware",
      "--disable-nested-config",
      "-c",
      ".oxlintrc.json",
      ...inputs.map(({ path }) => path),
    ],
    { cwd: dir, stderr: "inherit" },
  );

  const rows = decodeReport(result, inputs.length);

  for (const { path, rule, bad } of inputs) {
    const hits = rows.filter(({ filename }) => filename === path);
    assert.ok(
      hits.every((row) => row.rule && row.severity === "error"),
      path,
    );
    assert.equal(
      hits.some((row) => row.rule === rule),
      bad,
      rule + " in " + path,
    );
  }
};

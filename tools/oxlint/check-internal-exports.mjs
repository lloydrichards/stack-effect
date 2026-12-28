import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import config from "../../.oxlintrc.json";
import { decodeReport } from "./scan.mjs";

const rule = "layout/require-internal-jsdoc";

const probes = [
  ["packages/demo/src/internal/direct.ts", "export const x = 1;", 1],
  [
    "apps/demo/src/lib/internal/type.ts",
    "/** Mentions @internal */\nexport type X = string;",
    2,
  ],
  [
    "catalogs/demo/src/internal/local.ts",
    "const x = 1;\nexport { x as y };",
    2,
  ],
  [
    "packages/demo/src/internal/default.ts",
    "const x = 1; /** @internal */\nexport default x;",
    2,
  ],
  ["packages/demo/src/internal/assignment.ts", "const x = 1;\nexport = x;", 2],
  [
    "packages/demo/src/internal/tagged.ts",
    "/** @internal */\nexport const x = 1;",
  ],
  [
    "packages/demo/src/internal/alias.ts",
    "/** @internal */\nconst x = 1;\nexport { x as y };\nexport default x;",
  ],
  [
    "packages/demo/src/internal/import.ts",
    'import { x } from "./tagged";\nexport { x };\nexport { y } from "./alias";',
  ],
  [
    "packages/demo/src/internal/merged.ts",
    "interface Item {}\n/** @internal */\nconst Item = 1;\nexport type { Item };",
    4,
  ],
  [
    "packages/demo/src/internal/value.ts",
    'import type { Item } from "./tagged";\nconst Item = 1;\nexport { Item };',
    3,
  ],
  [
    "packages/demo/src/internal/typed.ts",
    "/** @internal */\ninterface Item {}\nconst Item = 1;\nexport { type Item };",
  ],
  ["packages/demo/src/public.ts", "export const x = 1;"],
];

export const checkInternalExports = (dir) => {
  const override = config.overrides.find(({ rules }) => rules[rule]);
  assert.equal(override?.rules[rule], "error");

  const profile = {
    categories: { correctness: "off" },
    plugins: [],
    jsPlugins: [resolve(import.meta.dir, "layout.mjs")],
    overrides: [override],
  };

  writeFileSync(join(dir, ".oxlintrc.json"), JSON.stringify(profile));

  for (const [path, source] of probes) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), source);
  }

  const result = Bun.spawnSync(
    [
      resolve(import.meta.dir, "../../node_modules/.bin/oxlint"),
      "--disable-nested-config",
      "--format=json",
      "-c",
      ".oxlintrc.json",
      ...probes.map(([path]) => path),
    ],
    { cwd: dir, stderr: "inherit" },
  );

  const rows = decodeReport(result, probes.length);

  for (const [path, , line] of probes) {
    const hits = rows.filter(
      (row) => row.filename === path && row.rule === rule,
    );

    assert.deepEqual(
      hits.map((row) => row.line),
      line ? [line] : [],
      path,
    );
  }
};

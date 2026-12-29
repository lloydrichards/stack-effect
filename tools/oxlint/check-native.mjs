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

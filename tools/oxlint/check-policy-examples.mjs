import assert from "node:assert/strict";
import { violations } from "./directives.mjs";
import {
  fallowIssues,
  lintIssues,
  scriptIssues,
  typeIssues,
  typeProject,
  workspaceManifest,
} from "./integrity.mjs";
import {
  catalogKeyIssues,
  serviceKeys,
  serviceKeyIssues,
} from "./service-keys.mjs";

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
  { overrides: [{ ...initial.overrides[0], excludeFiles: ["apps/cli/**"] }] },
  { overrides: [...initial.overrides, { files: ["*"], rules: { a: "off" } }] },
])
  assert.ok(lintIssues(initial, { ...initial, ...patch }).length);

assert.deepEqual(lintIssues(initial, full), []);

assert.ok(lintIssues(full, initial).length);

const depth = (limit) => ({ "max-depth": ["error", limit] });

const callbacks = (limit) => ({
  files: ["src/**"],
  rules: { "max-nested-callbacks": ["error", limit] },
});

const limits = { rules: depth(3), overrides: [callbacks(4)] };

for (const overrides of [
  [callbacks(4), { files: ["src/**"], rules: depth(99) }],
  [{ ...callbacks(4), rules: { ...callbacks(4).rules, ...depth(99) } }],
  [callbacks(4), callbacks(10)],
]) {
  assert.ok(lintIssues(limits, { ...limits, overrides }).length);
}

assert.deepEqual(
  lintIssues(limits, {
    ...limits,
    overrides: [
      callbacks(4),
      callbacks(3),
      { files: ["src/**"], rules: depth(3) },
    ],
  }),
  [],
);

for (const maximum of [2, 3])
  assert.deepEqual(
    lintIssues(limits, { ...limits, rules: depth({ max: maximum }) }),
    [],
  );

for (const id of ["eslint/max-depth", "eslint/max-nested-callbacks"])
  assert.ok(
    lintIssues(limits, {
      ...limits,
      overrides: [
        callbacks(4),
        { files: ["src/**"], rules: { [id]: ["error", 99] } },
      ],
    }).length,
  );

const except = { ...full.overrides[0], excludeFiles: ["fixtures/**"] };

assert.deepEqual(lintIssues({ ...full, overrides: [except] }, full), []);

// Oxlint accepts the bare name for built-in rules and several TypeScript
// plugin prefixes. Each spelling can override the same rule on matching files.
const arrayStyle = {
  rules: { "typescript/array-type": ["error", { default: "generic" }] },
};

for (const id of [
  "array-type",
  "typescript-eslint/array-type",
  "@typescript-eslint/array-type",
  "@typescript-eslint/eslint-plugin/array-type",
  "eslint-plugin-typescript/array-type",
  "eslint-plugin-typescript-eslint/array-type",
  "eslint-plugin-@typescript-eslint/array-type",
]) {
  const override = {
    files: ["src/**"],
    rules: { [id]: ["error", { default: "array" }] },
  };

  assert.ok(
    lintIssues(arrayStyle, { ...arrayStyle, overrides: [override] }).length,
    id,
  );

  assert.deepEqual(
    lintIssues(arrayStyle, {
      rules: { [id]: arrayStyle.rules["typescript/array-type"] },
    }),
    [],
  );
}

const equality = { rules: { "eslint/eqeqeq": "error" } };

assert.ok(
  lintIssues(equality, {
    ...equality,
    overrides: [{ files: ["src/**"], rules: { eqeqeq: ["error", "smart"] } }],
  }).length,
);

assert.deepEqual(
  lintIssues(equality, {
    ...equality,
    overrides: [
      { files: ["src/**"], rules: { "custom/eqeqeq": ["error", "smart"] } },
    ],
  }),
  [],
);

const unused = { rules: { "typescript/no-unused-vars": "error" } };

const duplicateAlias = {
  rules: { ...unused.rules, "eslint/no-unused-vars": "off" },
};

assert.deepEqual(lintIssues(duplicateAlias, unused), []);

const activeDuplicates = {
  rules: {
    "typescript/array-type": "warn",
    "@typescript-eslint/eslint-plugin/array-type": "error",
  },
};

const canonicalArray = { rules: { "typescript/array-type": "error" } };

assert.deepEqual(lintIssues(activeDuplicates, canonicalArray), []);

assert.throws(
  () => lintIssues(canonicalArray, activeDuplicates),
  /Duplicate rule alias/u,
);

assert.ok(
  lintIssues(activeDuplicates, { rules: { "array-type": "warn" } }).length,
);

const scopedUnused = {
  ...duplicateAlias,
  overrides: [{ files: ["src/**"], rules: { "no-unused-vars": "error" } }],
};

assert.ok(lintIssues(scopedUnused, duplicateAlias).length);

assert.deepEqual(lintIssues(scopedUnused, unused), []);

const activeLast = {
  rules: { "eslint/no-unused-vars": "off", ...unused.rules },
};

assert.ok(
  lintIssues(activeLast, { rules: { "no-unused-vars": "off" } }).length,
);

assert.throws(
  () => lintIssues(unused, duplicateAlias),
  /Duplicate rule alias/u,
);

assert.deepEqual(
  lintIssues(
    { rules: { "eslint/require-await": "error" } },
    {
      rules: {
        "eslint/require-await": "error",
        "typescript/require-await": "error",
      },
    },
  ),
  [],
);

assert.ok(
  lintIssues(
    { rules: { "typescript/no-namespace": "error" } },
    { rules: { "no-namespace": "error" } },
  ).length,
);

const sort = "typescript/require-array-sort-compare";
const allArrays = { [sort]: ["error", { ignoreStringArrays: false }] };

const scopedSort = {
  rules: { [sort]: "error" },
  overrides: [{ files: ["src/**"], rules: allArrays }],
};

const globalSort = { rules: allArrays };

assert.deepEqual(lintIssues(scopedSort, globalSort), []);

assert.ok(lintIssues(scopedSort, { rules: scopedSort.rules }).length);

assert.ok(lintIssues(globalSort, scopedSort).length);

assert.ok(
  lintIssues(globalSort, {
    ...globalSort,
    overrides: [{ files: ["scripts/**"], rules: scopedSort.rules }],
  }).length,
);

for (const id of [
  "require-array-sort-compare",
  "typescript-eslint/require-array-sort-compare",
  "@typescript-eslint/require-array-sort-compare",
])
  assert.ok(
    lintIssues(globalSort, {
      ...globalSort,
      overrides: [{ files: ["src/**"], rules: { [id]: "error" } }],
    }).length,
  );

const exempt = [{ files: ["scripts/**"], rules: scopedSort.rules }];

assert.ok(
  lintIssues(
    { rules: scopedSort.rules, overrides: exempt },
    { ...globalSort, overrides: exempt },
  ).length,
);

const rule = "anti-slop-effect/no-manual-tagged-union";
const preset = { extends: ["./tools/oxlint/anti-slop.json"] };

const generatedPath = "tools/oxlint/generated-catalog.json";
const sibling = { extends: ["./anti-slop.json"] };
const constructorRule = "anti-slop-effect/no-service-constructor-imports";

const narrowed = {
  [constructorRule]: [
    "error",
    { protectedModules: [{ module: "one.ts", owner: "owner.ts" }] },
  ],
};

for (const patch of [
  { rules: narrowed },
  { overrides: [{ files: ["apps/**"], rules: narrowed }] },
  { extends: ["another-preset", ...sibling.extends] },
  { extends: [...sibling.extends, "another-preset"] },
])
  assert.ok(
    lintIssues(sibling, { ...sibling, ...patch }, generatedPath).length,
  );

assert.deepEqual(
  lintIssues(
    sibling,
    {
      ...sibling,
      overrides: [
        { files: ["apps/**"], rules: { [constructorRule]: "error" } },
      ],
    },
    generatedPath,
  ),
  [],
);

const partial = {
  ...preset,
  rules: { [rule]: ["error", { mode: "changed" }] },
  overrides: [
    { files: ["src/**"], rules: { [rule]: "error" } },
    ...full.overrides,
  ],
};

const promoted = { ...preset, overrides: full.overrides };

assert.deepEqual(lintIssues(partial, promoted), []);

const unknown = ["unknown", ...preset.extends];

assert.ok(
  lintIssues(
    { ...partial, extends: unknown },
    { ...promoted, extends: unknown },
  ).length,
);

assert.ok(lintIssues(promoted, partial).length);

for (const patch of [
  { rules: partial.rules },
  { rules: { [rule]: "off" } },
  { extends: [...preset.extends, "another-preset"] },
  { overrides: [] },
  {
    overrides: [
      { files: ["src/**"], rules: { [rule]: "warn" } },
      ...full.overrides,
    ],
  },
]) {
  assert.ok(lintIssues(partial, { ...promoted, ...patch }).length);
}

assert.deepEqual(
  lintIssues(initial, { ...initial, rules: { ...initial.rules, d: "error" } }),
  [],
);

assert.ok(
  scriptIssues(
    { scripts: { "okf:check": "okf-graph validate .okf --json" } },
    { scripts: { "okf:check": "true" } },
  ).length,
);

assert.ok(
  scriptIssues(
    { scripts: { check: "bun run lint && tsc" } },
    { scripts: { check: "tsc" } },
  ).length,
);

for (const name of [
  "test",
  "test:e2e",
  "test:storybook:canvas",
  "build",
  "prebuild",
  "verify:library",
  "verify:package",
  "docs:check",
  "docs:generate",
  "catalog:reset-workspace",
  "catalog:validate-workspace",
  "assets:generate",
  "check:starter",
  "check:registry",
]) {
  const scripts = { [name]: "bun run checks.ts" };
  const expected = ["changed script " + name];

  assert.deepEqual(scriptIssues({ scripts }, {}), expected);

  assert.deepEqual(
    scriptIssues({ scripts }, { scripts: { [name]: "true" } }),
    expected,
  );

  assert.deepEqual(
    scriptIssues({ scripts }, { scripts: { ...scripts, dev: "vite" } }),
    [],
  );
}

assert.deepEqual(
  scriptIssues(
    { scripts: { storybook: "storybook dev" } },
    {},
    "apps/cli/package.json",
  ),
  ["changed script storybook"],
);

for (const [app, name] of [
  ["docs", "react-router"],
  ["docs", "playwright"],
  ["cli", "playwright"],
]) {
  const manifest = { scripts: { [name]: "true" } };

  assert.deepEqual(
    scriptIssues({}, manifest, "apps/" + app + "/package.json"),
    ["shadowed binary " + name],
  );

  assert.deepEqual(scriptIssues({}, manifest, "apps/demo/package.json"), []);
}

const isWorkspaceManifest = workspaceManifest({
  workspaces: {
    packages: [
      "apps/*",
      "./tools/author-docs/",
      "packages/nested/*",
      "!packages/nested/demo",
    ],
  },
});

assert.ok(isWorkspaceManifest("package.json"));

assert.ok(isWorkspaceManifest("apps/docs/package.json"));

assert.ok(isWorkspaceManifest("tools/author-docs/package.json"));

assert.ok(isWorkspaceManifest("packages/nested/example/package.json"));

assert.ok(!isWorkspaceManifest("packages/nested/demo/package.json"));

assert.ok(!isWorkspaceManifest("apps/cli/test/example/package.json"));

assert.ok(!isWorkspaceManifest("apps/docs/tsconfig.json"));

const recursive = workspaceManifest({
  workspaces: ["packages/platform/**", "!packages/platform/fixtures/**"],
});

const prefixPackage = "packages/platform/package.json";

assert.ok(recursive(prefixPackage));

assert.ok(recursive("packages/platform/client/package.json"));

assert.ok(!recursive("packages/platform/fixtures/package.json"));

assert.ok(!recursive("packages/platform/fixtures/demo/package.json"));

assert.deepEqual(
  [prefixPackage]
    .filter(recursive)
    .flatMap((path) =>
      scriptIssues({ scripts: { test: "vitest run" } }, {}, path),
    ),
  ["changed script test"],
);

const workspace = { workspaces: ["apps/*", "packages/*"] };

assert.deepEqual(scriptIssues(workspace, { workspaces: ["apps/*"] }), [
  "narrowed workspaces",
]);

assert.deepEqual(
  scriptIssues(workspace, {
    workspaces: [...workspace.workspaces, "!apps/docs"],
  }),
  ["narrowed workspaces"],
);

assert.deepEqual(
  scriptIssues(workspace, {
    workspaces: [...workspace.workspaces, "catalogs/*"],
  }),
  [],
);

assert.deepEqual(
  scriptIssues(workspace, { workspaces: { packages: workspace.workspaces } }),
  [],
);

assert.deepEqual(
  scriptIssues(
    { scripts: { dev: "vite" } },
    { scripts: { test: "vitest run" } },
  ),
  [],
);

assert.deepEqual(
  scriptIssues(
    { scripts: { generate: "docgen" } },
    {},
    "tools/author-docs/package.json",
  ),
  ["changed script generate"],
);

assert.deepEqual(
  scriptIssues({ scripts: { generate: "demo" } }, {}, "apps/demo/package.json"),
  [],
);

const lint = "oxlint --threads=1 --type-aware .";
const generate = "bun run --cwd apps/docs react-router typegen";
const withTypes = { scripts: { lint: generate + " && " + lint } };

assert.deepEqual(scriptIssues({ scripts: { lint } }, withTypes), []);

assert.ok(scriptIssues(withTypes, { scripts: { lint } }).length);

assert.ok(
  scriptIssues({ scripts: { lint } }, { scripts: { lint: generate } }).length,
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

for (const path of [
  "tsconfig.json",
  "packages/config-typescript/vite.json",
  "packages/tsconfig.author-dts.json",
  "apps/docs/tsconfig.json",
  "tools/author-docs/tsconfig.build.json",
])
  assert.ok(typeProject(path), path);

assert.ok(!typeProject("catalogs/official/templates/example/tsconfig.json"));

assert.ok(!typeProject("packages/config-typescript/package.json"));

assert.ok(typeIssues({ compilerOptions: { types: [] } }, {}).length);

const strict = { compilerOptions: { strict: true } };

for (const key of [
  "strictFunctionTypes",
  "strictPropertyInitialization",
  "useUnknownInCatchVariables",
  "noImplicitThis",
  "noPropertyAccessFromIndexSignature",
])
  assert.deepEqual(
    typeIssues(strict, { compilerOptions: { strict: true, [key]: false } }),
    ["changed " + key],
  );

assert.deepEqual(
  typeIssues(strict, {
    compilerOptions: { strict: true, strictFunctionTypes: true },
  }),
  [],
);

assert.ok(typeIssues({}, { compilerOptions: { skipLibCheck: true } }).length);

assert.deepEqual(
  typeIssues(
    { compilerOptions: { noCheck: true } },
    { compilerOptions: { noCheck: false } },
  ),
  [],
);

for (const source of [
  "// oxlint-disable",
  "/* eslint-disable-line no-var */",
  "// oxlint-disable-next-line -- blanket",
  "// @ts-ignore",
  "/// @ts-ignore",
  "/* explanation\n * @ts-expect-error */",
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

const serviceSource = [
  'import { Context as C } from "effect";',
  'import * as Fx from "effect";',
  'import { Reference as ref } from "effect/Context";',
  'import * as Context from "effect/Context";',
  'export class Cache extends C.Service<Cache>()("app/cache") {}',
  'export const Root = ref<string>("app/root", { defaultValue: () => "/" });',
  'const registry = <T>() => Fx.Context.Service<T>("app/registry");',
  'export const Query = Context["Service"]<string>(`app/query`);',
].join("\n");

const keys = serviceKeys("src/services.ts", serviceSource);

assert.deepEqual(
  keys.map(({ key }) => key),
  ["app/cache", "app/root", "app/registry", "app/query"],
);

assert.deepEqual(serviceKeyIssues(keys, keys), []);

assert.deepEqual(
  serviceKeys(
    "src/other.ts",
    [
      'import { Context } from "other";',
      'import type { Service } from "effect/Context";',
      'const unrelated = Context.Service("app/cache");',
      'const text = "Context.Service(key)";',
      'const local = (Context) => Context.Service("app/root");',
    ].join("\n"),
  ),
  [],
);

const otherKey = (argument) =>
  serviceKeys(
    "src/other.ts",
    `import { Service } from "effect/Context";
export const Another = Service(${argument});`,
  );

for (const expression of [
  'C.Service("app/cache")',
  'C.Reference("app/cache", { defaultValue: () => 0 })',
  '() => { return C.Service("app/cache"); }',
]) {
  const [key] = serviceKeys(
    "src/default.ts",
    `import { Context as C } from "effect"; export default ${expression};`,
  );

  assert.equal(key.owner, "src/default.ts#default");
  assert.equal(key.key, "app/cache");
}

const aliasedKeys = (key) =>
  serviceKeys(
    "src/aliases.ts",
    [
      'import * as Fx from "effect";',
      'import { Service as provide } from "effect/Context";',
      'import { Context as Foreign } from "other";',
      "const context = Fx.Context;",
      "const { Service: build } = context;",
      "const { Context: { Reference: ref } } = Fx;",
      "const define = build<string>;",
      "const tag = provide<Cache>();",
      'export class Cache extends tag("app/alias") {}',
      'export const Root = ref("app/base", { defaultValue: () => "/" });',
      "export const Query = define(" + key + ");",
      "const { Service: unrelated } = Foreign;",
      'const Fake = unrelated("app/fake");',
      'const local = (define) => define("app/local");',
      "let variable = build;",
      "variable = unrelated;",
      'const Mutable = variable("app/mutable");',
    ].join("\n"),
  );

assert.deepEqual(
  serviceKeys(
    "src/destructure.ts",
    [
      'import { Context } from "effect";',
      "const { Service: build = fallback } = Context;",
      'export const Cache = build("app/cache");',
    ].join("\n"),
  ).map(({ key }) => key),
  ["app/cache"],
);

const builtKeys = (second) =>
  serviceKeys(
    "src/builders.ts",
    [
      'import { Service as make } from "effect/Context";',
      "const build = make<Cache>();",
      "const alias = build;",
      'export class Cache extends build("app/cache") {}',
      "export class Queue extends " + second + '("app/queue") {}',
    ].join("\n"),
  );

assert.match(
  serviceKeyIssues(builtKeys("alias"), [])[0].message,
  /Reusing a builder/u,
);

assert.deepEqual(serviceKeyIssues(builtKeys("make<Queue>()"), []), []);

assert.deepEqual(serviceKeyIssues(builtKeys("make"), []), []);

const aliased = aliasedKeys('"app/cache"');

assert.deepEqual(
  aliased.map(({ owner, key }) => [owner, key]),
  [
    ["src/aliases.ts#Cache", "app/alias"],
    ["src/aliases.ts#Root", "app/base"],
    ["src/aliases.ts#Query", "app/cache"],
  ],
);

assert.match(
  serviceKeyIssues([...keys, ...aliased], keys)[0].message,
  /Duplicate Context key/u,
);

assert.match(
  serviceKeyIssues(aliasedKeys('"renamed"'), aliased)[0].message,
  /Preserve Context key/u,
);

assert.match(
  serviceKeyIssues(aliasedKeys("computed"), [])[0].message,
  /nonempty literal/u,
);

const { owner: _owner, key: _key, builder: _builder, ...first } = keys[0];

const duplicate = serviceKeyIssues([...otherKey('"app/cache"'), ...keys], keys);

assert.deepEqual(duplicate, [
  {
    filename: "src/other.ts",
    line: 2,
    column: 32,
    offset: 73,
    length: 11,
    first,
    message:
      'Duplicate Context key "app/cache" first declared at src/services.ts:5.',
  },
]);

for (const argument of ['"  "', "name", "`app/${name}`"]) {
  assert.match(
    serviceKeyIssues(otherKey(argument), [])[0].message,
    /nonempty literal/u,
  );
}

assert.match(
  serviceKeyIssues(otherKey('"renamed"'), otherKey('"original"'))[0].message,
  /Preserve Context key "original"/u,
);

const generatedKeys = [
  ...serviceKeys("apps/browser/src/cache.ts", serviceSource),
  ...serviceKeys("apps/server/src/cache.ts", serviceSource),
];

const packages = new Set([
  "apps/browser/package.json",
  "apps/server/package.json",
]);

assert.deepEqual(catalogKeyIssues(generatedKeys, packages), []);

const finalized = serviceKeys(
  "apps/server/src/nested/extra.ts",
  [
    'import { Context } from "effect";',
    'const Extra = Context.Service("app/cache");',
  ].join("\n"),
);

assert.equal(
  catalogKeyIssues([...generatedKeys, ...finalized], packages)[0].filename,
  "apps/server/src/nested/extra.ts",
);

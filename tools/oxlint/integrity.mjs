import { posix } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import shared from "./anti-slop.json";

const entries = (value) => Object.entries(value ?? {});
const parts = (value) => (Array.isArray(value) ? value : [value]);
const strength = (value) => ({ off: 0, warn: 1, error: 2 })[value] ?? value;

const fullError = (setting) => {
  const [level, options] = parts(setting);

  return strength(level) === 2 && options?.mode !== "changed";
};

const sortRule = "require-array-sort-compare";
const allArrays = ["error", { ignoreStringArrays: false }];

const includesStrings = (id, before, after) =>
  id === sortRule && before === "error" && same(after, allArrays);

const limit = ([value]) =>
  value && Object.keys(value).length === 1 && Object.hasOwn(value, "max")
    ? value.max
    : value;

const tighterLimit = (id, was, options) =>
  (id === "max-depth" || id === "max-nested-callbacks") &&
  was.length === 1 &&
  options.length === 1 &&
  Number.isInteger(limit(was)) &&
  Number.isInteger(limit(options)) &&
  limit(options) >= 0 &&
  limit(options) <= limit(was);

const weaker = (id, before, after) => {
  const [old, ...was] = parts(before);
  const [level, ...options] = parts(after);

  if (strength(old) === 0) return false;

  if (strength(level) < strength(old)) return true;

  if (same(was, options)) return false;

  if (includesStrings(id, before, after) || tighterLimit(id, was, options))
    return false;

  return changesOptions(was, options, after);
};

const changesOptions = (was, options, after) => {
  // Removing changed-line filtering preserves every semantic option.
  if (was[0]?.mode !== "changed" || !fullError(after)) return true;

  const full = { ...was[0] };
  delete full.mode;

  return !same(Object.keys(full).length ? [full] : [], options);
};

const ruleIssues = (before = {}, after = {}) => {
  const issues = [];

  for (const [id, setting] of entries(before)) {
    if (after[id] === undefined) {
      if (strength(parts(setting)[0]) !== 0) issues.push("removed " + id);
    } else if (weaker(id, setting, after[id]))
      issues.push("weakened or reconfigured " + id);
  }

  for (const [id, setting] of entries(after)) {
    if (before[id] === undefined && !fullError(setting))
      issues.push("new exception " + id);
  }

  return issues;
};

const removed = (before = [], after = []) =>
  before.some((item) => !after.some((value) => same(value, item)));

const settings = (before, after) => {
  const issues = [
    ...ruleIssues(before.rules, after.rules),
    ...ruleIssues(before.categories, after.categories),
  ];

  // An earlier preset can contribute scoped overrides even when the final
  // preset owns the global rule. Review any change to the chain as a unit.
  if (!same(before.extends, after.extends)) issues.push("changed extends");

  for (const key of ["plugins", "jsPlugins"]) {
    if (removed(before[key], after[key])) issues.push("removed " + key);
  }

  for (const key of ["settings", "options"]) {
    for (const [name, value] of entries(before[key])) {
      if (!same(value, after[key]?.[name])) issues.push("changed " + name);
    }
  }

  if (removed(after.ignorePatterns, before.ignorePatterns))
    issues.push("expanded ignores");

  return issues;
};

// Only the final preset has unambiguous precedence over earlier presets.
const effective = (config, path) => {
  const preset = config.extends?.at(-1);

  return preset &&
    posix.join(posix.dirname(path), preset) === "tools/oxlint/anti-slop.json"
    ? { ...config, rules: { ...shared.rules, ...config.rules } }
    : config;
};

const remainingOverrides = (before, after) => {
  if (
    before.extends?.some(
      (preset) =>
        ![
          "./node_modules/@effect/tsgo/oxlint-presets/strict.json",
          "./tools/oxlint/anti-slop.json",
          "./anti-slop.json",
        ].includes(preset),
    )
  )
    return before.overrides ?? [];

  const scoped = new Set(
    (after.overrides ?? []).flatMap(({ rules }) => Object.keys(rules ?? {})),
  );

  return (before.overrides ?? []).flatMap((override) => {
    const { files, rules, ...other } = override;

    if (!rules || Object.keys(other).length) return [override];

    const remaining = entries(rules).filter(
      ([id, rule]) =>
        scoped.has(id) || !fullError(rule) || !same(after.rules?.[id], rule),
    );

    return remaining.length
      ? [{ files, rules: Object.fromEntries(remaining) }]
      : [];
  });
};

// Later overrides can overlap earlier globs. Check new assignments against
// every earlier setting, even when both use error severity.
const alreadyScoped = (old, index, id, before, config) =>
  old[index]?.rules?.[id] !== undefined &&
  same(before.rules?.[id], config.rules?.[id]);

const shadowIssues = (before, old, config) => {
  const earlier = [config.rules];
  const issues = [];

  for (const [index, { rules }] of (config.overrides ?? []).entries()) {
    for (const [id, setting] of entries(rules)) {
      if (alreadyScoped(old, index, id, before, config)) continue;

      if (
        earlier.some(
          (prior) =>
            prior?.[id] !== undefined && weaker(id, prior[id], setting),
        )
      )
        issues.push(`weakened ${id} in override ${index}`);
    }

    earlier.push(rules);
  }

  return issues;
};

// These names have separate core and TypeScript implementations in Oxlint.
// For other built-ins, a bare rule name can replace a prefixed setting.
const distinct = new Set([
  "no-implied-eval",
  // With the import plugin, bare no-namespace means import/no-namespace.
  "no-namespace",
  "prefer-promise-reject-errors",
  "require-await",
]);

const canonical = (id) => {
  const plugin = id
    .replace(/^eslint-plugin-/u, "")
    .replace(/^@typescript-eslint\/eslint-plugin\//u, "typescript/");

  const name = plugin.replace(
    /^(?:eslint|typescript|@?typescript-eslint)\//u,
    "",
  );

  return distinct.has(name) &&
    /^(?:typescript|@?typescript-eslint)\//u.test(plugin)
    ? "typescript/" + name
    : name;
};

const normalize = (config, base) => {
  if (!config.rules) return config;
  const rules = {};
  const groups = Object.groupBy(entries(config.rules), ([id]) => canonical(id));

  for (const [name, aliases] of Object.entries(groups)) {
    if (aliases.length === 1) {
      rules[name] = aliases[0][1];
      continue;
    }

    // Compare existing aliases by their effective setting. Reject new or reordered duplicates.
    const earlier = entries(base?.rules).filter(
      ([id]) => canonical(id) === name,
    );

    if (!same(earlier, aliases))
      throw new Error("Duplicate rule alias for " + name);
    // Oxlint applies the last alias, even when that spelling disables the rule.
    rules[name] = aliases.at(-1)[1];
  }

  return { ...config, rules };
};

const profile = (config, base = config) => ({
  ...normalize(config, base),
  overrides: config.overrides?.map((scope, index) =>
    normalize(scope, base.overrides?.[index]),
  ),
});

const sameExclusions = (before, after) =>
  same(before.excludeFiles, after.excludeFiles) ||
  (!after.excludeFiles?.length &&
    Object.keys(after).every((key) => key === "files" || key === "rules") &&
    same(before.rules, after.rules) &&
    Object.values(after.rules).every(fullError));

export const lintIssues = (base, currentConfig, path = ".oxlintrc.json") => {
  const before = profile(base);
  const after = profile(currentConfig, base);

  if (!same(before.extends, after.extends)) return ["changed extends"];
  const previous = effective(before, path);
  const nextConfig = effective(after, path);

  const old = remainingOverrides(before, nextConfig);

  const issues = [
    ...settings(previous, nextConfig),
    ...shadowIssues(previous, old, nextConfig),
  ];

  const current = after.overrides ?? [];

  // Preserve order because later overrides can shadow earlier ones.
  for (const [index, override] of old.entries()) {
    const next = current[index];

    if (!same(override.files, next?.files) || !sameExclusions(override, next))
      issues.push(`changed scope of override ${index}`);
    else issues.push(...settings(override, next));
  }

  for (const override of current.slice(old.length))
    issues.push(...settings({}, override));

  return issues;
};

// Keep every existing validation entry point that CI invokes directly or
// through Bun and Turbo. Adding a new task does not relax an existing one.
const gates = new Set([
  "check",
  "format:check",
  "okf:check",
  "lint",
  "type-check",
  "prepare",
  "build",
  "prebuild",
  "test",
  "test:e2e",
  "test:storybook:canvas",
  "verify:library",
  "verify:package",
  "docs:check",
  "docs:generate",
  "assets:generate",
  "check:starter",
  "check:registry",
  "catalog:reset-workspace",
  "catalog:validate-workspace",
]);

const gate = (name, path) =>
  gates.has(name) ||
  name.startsWith("lint:") ||
  (name === "generate" && path === "tools/author-docs/package.json") ||
  (name === "storybook" && path === "apps/cli/package.json");

// Bun checks package scripts before running a local binary.
const binaries = new Map([
  ["apps/docs/package.json", ["react-router", "playwright"]],
  ["apps/cli/package.json", ["playwright"]],
]);

const workspacePatterns = ({ workspaces }) =>
  Array.isArray(workspaces) ? workspaces : (workspaces?.packages ?? []);

// Select from the base revision so changing a glob cannot hide a script removal.
export const workspaceManifest = (manifest) => {
  const include = [];
  const exclude = [];

  for (const pattern of workspacePatterns(manifest)) {
    const negative = pattern.startsWith("!");
    const directory = negative ? pattern.slice(1) : pattern;
    const target = negative ? exclude : include;

    // Match the manifest so ** can consume zero directories at the prefix.
    const root = directory.replace(/^\.\//u, "").replace(/\/+$/u, "");

    target.push(new Bun.Glob(root + "/package.json"));
  }

  return (path) => {
    if (path === "package.json") return true;

    if (posix.basename(path) !== "package.json") return false;
    const matches = (glob) => glob.match(path);

    return include.some(matches) && !exclude.some(matches);
  };
};

const narrowsWorkspaces = (before, after) => {
  const old = workspacePatterns(before);
  const next = workspacePatterns(after);

  return (
    old.some((glob) => !glob.startsWith("!") && !next.includes(glob)) ||
    next.some((glob) => glob.startsWith("!") && !old.includes(glob))
  );
};

export const scriptIssues = (before, after, path = "package.json") => {
  const issues = entries(before.scripts)
    .filter(([name]) => gate(name, path))
    .filter(([name, command]) => {
      const next = after.scripts?.[name] ?? "";

      if (name !== "lint" || command === next) return command !== next;

      const lint = "oxlint --threads=1 --type-aware";

      const withTypes = command.replace(
        lint,
        "bun run --cwd apps/docs react-router typegen && " + lint,
      );

      if (next === withTypes) return false;

      const original = command.replace(
        "oxlint --type-aware",
        "oxlint --threads=1 --type-aware",
      );

      return (
        next !==
        "bun run lint:integrity && bun run lint:directives && " + original
      );
    })
    .map(([name]) => "changed script " + name);

  for (const name of binaries.get(path) ?? []) {
    if (before.scripts?.[name] !== after.scripts?.[name])
      issues.push("shadowed binary " + name);
  }

  if (path === "package.json" && narrowsWorkspaces(before, after))
    issues.push("narrowed workspaces");

  return issues;
};

export const typeProject = (path) =>
  /^packages\/config-typescript\/(?:base|vite)\.json$/u.test(path) ||
  /^(?:(?:apps|packages|catalogs|tools)\/(?:[^/]+\/)?)?tsconfig(?:\.[^/]+)?\.json$/u.test(
    path,
  );

// An omitted flag may be inherited. Only an explicit tightening is safe.
const flagIssues = (old, next, strictValue, flags) =>
  flags
    .filter((key) => old[key] !== next[key] && next[key] !== strictValue)
    .map((key) => "changed " + key);

export const typeIssues = (before, after) => {
  const issues = [
    "extends",
    "include",
    "exclude",
    "files",
    "references",
  ].filter((key) => !same(before[key], after[key]));

  const old = before.compilerOptions ?? {};
  const next = after.compilerOptions ?? {};

  for (const key of ["plugins", "types"]) {
    if (!same(old[key], next[key])) issues.push("changed " + key);
  }

  issues.push(
    ...flagIssues(old, next, true, [
      "strict",
      "alwaysStrict",
      "noImplicitAny",
      "noImplicitThis",
      "strictBindCallApply",
      "strictBuiltinIteratorReturn",
      "strictFunctionTypes",
      "strictNullChecks",
      "strictPropertyInitialization",
      "useUnknownInCatchVariables",
      "exactOptionalPropertyTypes",
      "noPropertyAccessFromIndexSignature",
      "noUncheckedIndexedAccess",
      "noUncheckedSideEffectImports",
      "noUnusedLocals",
      "noUnusedParameters",
      "noImplicitReturns",
      "noImplicitOverride",
      "noFallthroughCasesInSwitch",
    ]),
  );
  issues.push(
    ...flagIssues(old, next, false, [
      "noCheck",
      "skipLibCheck",
      "skipDefaultLibCheck",
    ]),
  );

  return issues;
};

export const fallowIssues = (before, after) => {
  const issues = [];

  for (const key of [
    "ignorePatterns",
    "ignoreExports",
    "ignoreDependencies",
    "usedClassMembers",
  ]) {
    if (removed(after[key], before[key])) issues.push("expanded " + key);
  }

  if (removed(after.production?.ignore, before.production?.ignore))
    issues.push("expanded production ignores");

  return issues;
};

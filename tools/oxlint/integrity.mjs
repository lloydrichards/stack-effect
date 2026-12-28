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

const sortRule = "typescript/require-array-sort-compare";
const allArrays = ["error", { ignoreStringArrays: false }];

const includesStrings = (id, before, after) =>
  id === sortRule && before === "error" && same(after, allArrays);

const tighterLimit = (id, was, options) =>
  (id === "max-depth" || id === "max-nested-callbacks") &&
  was.length === 1 &&
  options.length === 1 &&
  Number.isInteger(was[0]) &&
  Number.isInteger(options[0]) &&
  options[0] >= 0 &&
  options[0] < was[0];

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

  for (const key of ["extends", "plugins", "jsPlugins"]) {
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

export const lintIssues = (before, after, path = ".oxlintrc.json") => {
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

    if (
      !same(override.files, next?.files) ||
      !same(override.excludeFiles, next?.excludeFiles)
    )
      issues.push(`changed scope of override ${index}`);
    else issues.push(...settings(override, next));
  }

  for (const override of current.slice(old.length))
    issues.push(...settings({}, override));

  return issues;
};

export const scriptIssues = (before, after) =>
  entries(before.scripts)
    .filter(([name]) =>
      /^(?:lint(?::.*)?|type-check|check|format:check|prepare)$/u.test(name),
    )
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

  if (!same(old.plugins, next.plugins)) issues.push("changed plugins");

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

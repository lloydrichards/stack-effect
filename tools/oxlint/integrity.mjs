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

const weaker = (id, before, after) => {
  const [old, ...was] = parts(before);
  const [level, ...options] = parts(after);

  if (strength(old) === 0) return false;

  if (strength(level) < strength(old)) return true;

  if (same(was, options)) return false;

  if (includesStrings(id, before, after)) return false;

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
const effective = (config) =>
  config.extends?.at(-1) === "./tools/oxlint/anti-slop.json"
    ? { ...config, rules: { ...shared.rules, ...config.rules } }
    : config;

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

// An override at error severity can still restore the string-array exemption.
const sortIssues = (config) => {
  if (!same(config.rules?.[sortRule], allArrays)) return [];

  return (config.overrides ?? []).flatMap(({ rules }, index) =>
    rules?.[sortRule] !== undefined && !same(rules[sortRule], allArrays)
      ? [`weakened ${sortRule} in override ${index}`]
      : [],
  );
};

export const lintIssues = (before, after) => {
  const nextConfig = effective(after);

  const issues = [
    ...settings(effective(before), nextConfig),
    ...sortIssues(nextConfig),
  ];

  const old = remainingOverrides(before, nextConfig);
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

export const typeIssues = (before, after) => {
  const issues = [
    "extends",
    "include",
    "exclude",
    "files",
    "references",
  ].filter((key) => !same(before[key], after[key]));

  const options = after.compilerOptions ?? {};

  for (const key of [
    "strict",
    "noImplicitAny",
    "strictNullChecks",
    "exactOptionalPropertyTypes",
    "noUncheckedIndexedAccess",
    "noUnusedLocals",
    "noUnusedParameters",
    "noImplicitReturns",
    "noImplicitOverride",
    "noFallthroughCasesInSwitch",
    "noCheck",
    "plugins",
  ]) {
    if (!same(before.compilerOptions?.[key], options[key]))
      issues.push("changed " + key);
  }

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

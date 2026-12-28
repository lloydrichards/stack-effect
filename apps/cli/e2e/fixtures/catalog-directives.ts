import profile from "../../../../tools/oxlint/anti-slop.json";

export const isUnusedDirective = (code: string | undefined, message: string) =>
  code === undefined &&
  /^Unused (?:oxlint|eslint)-disable directive\b/u.test(message);

const sharedRule = (rule: string) =>
  profile.jsPlugins.some((plugin) => rule.startsWith(plugin.name + "/"));

// The generated project's own linter checks directives for native rules.
// Keep blanket suppressions and every namespace in the shared profile.
export const checksDirective = (comment: string) => {
  // For a mixed directive Oxlint can highlight just one unused rule.
  if (
    /^[\w@./-]+$/u.test(comment) &&
    !/^(?:oxlint|eslint)-disable/u.test(comment)
  )
    return sharedRule(comment);

  const rules = comment
    .split("--")[0]
    ?.match(
      /(?:oxlint|eslint)-disable(?:-next-line|-line)?[ \t]+([^\r\n*]+)/u,
    )?.[1]
    ?.trim();

  return !rules || rules.split(/[,\s]+/u).some(sharedRule);
};

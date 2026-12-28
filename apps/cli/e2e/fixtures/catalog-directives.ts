import profile from "../../../../tools/oxlint/anti-slop.json";

// The generated project's own linter checks directives for native rules.
// Keep blanket suppressions and every namespace in the shared profile.
export const checksDirective = (comment: string) => {
  const rules = comment
    .split("--")[0]
    ?.match(
      /(?:oxlint|eslint)-disable(?:-next-line|-line)?[ \t]+([^\r\n*]+)/u,
    )?.[1]
    ?.trim();

  return (
    !rules ||
    rules
      .split(/[,\s]+/u)
      .some((rule) =>
        profile.jsPlugins.some((plugin) => rule.startsWith(plugin.name + "/")),
      )
  );
};

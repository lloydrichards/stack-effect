import { parseSync } from "oxc-parser";

const lint = /^(?:oxlint|eslint)-disable\b/u;

const scoped =
  /^(?:oxlint|eslint)-disable-(?:next-line|line)\s+[\w@/-]+(?:\s*,\s*[\w@/-]+)*\s+--\s+\S/u;

const problem = (text) => {
  if (lint.test(text) && !scoped.test(text))
    return "Name the rule on this line or the next and add -- reason.";

  if (/^@ts-(?:ignore|nocheck)\b/u.test(text))
    return "Remove the TypeScript suppression.";

  if (
    /^@ts-expect-error\b/u.test(text) &&
    !/^@ts-expect-error\s+\S/u.test(text)
  )
    return "Explain the expected type error.";
};

export const violations = (path, source) => {
  const { comments, errors } = parseSync(path, source);

  if (errors.length)
    throw new Error(`Cannot inspect ${path}: ${errors[0].message}`);

  return comments.flatMap(({ value, start }) => {
    // TypeScript reads triple-slash comments and the final line of blocks.
    const last = value
      .split(/\r?\n/u)
      .at(-1)
      .replace(/^\s*[/*]?\s*/u, "");

    const issue =
      problem(value.trim()) ?? (last.startsWith("@ts-") && problem(last));

    return issue
      ? [`${path}:${source.slice(0, start).split("\n").length} ${issue}`]
      : [];
  });
};

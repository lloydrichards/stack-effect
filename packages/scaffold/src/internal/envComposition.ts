import { ApplyError } from "@repo/domain/Apply";
import type { CompositionOperation } from "@repo/domain/Plan";
import { Effect } from "effect";

type Entry = Extract<CompositionOperation, { _tag: "env-example" }>;

// A key-looking line inside a quoted multiline value belongs to the preceding assignment.
const closingQuote = (value: string, quote: string) => {
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && quote !== "'") i++;
    else if (value[i] === quote) return true;
  }

  return false;
};

/** @internal */
export const composeEnvExample = Effect.fnUntraced(function* (
  path: string,
  contents: string,
  entries: ReadonlyArray<Entry>,
) {
  const names = new Set<string>();
  let quote: string | undefined;

  for (const line of contents.split(/\r?\n/u)) {
    if (quote !== undefined) {
      if (closingQuote(line, quote)) quote = undefined;
      continue;
    }

    const assignment =
      /^\s*(#\s*)?(?:export\s+)?([A-Za-z_][\w]*)\s*=\s*(.*)$/u.exec(line);

    if (!assignment?.[2]) continue;
    names.add(assignment[2]);
    const value = assignment[3] ?? "";
    const first = value.charAt(0);

    if (
      !assignment[1] &&
      /^["'`]/u.test(first) &&
      !closingQuote(value.slice(1), first)
    )
      quote = first;
  }

  if (quote !== undefined)
    return yield* new ApplyError({
      message: `Unclosed quoted value in ${path}.`,
    });
  const newline = contents.includes("\r\n") ? "\r\n" : "\n";

  const blocks = entries.flatMap((entry) =>
    names.has(entry.name)
      ? []
      : [
          `# ${entry.comment}${newline}${entry.commented ? "# " : ""}${entry.name}=${entry.value}`,
        ],
  );

  if (blocks.length === 0) return contents;
  const separator = contents === "" || contents.endsWith("\n") ? "" : newline;

  return contents + separator + blocks.join(newline) + newline;
});

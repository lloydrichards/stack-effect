import { ApplyError } from "@repo/domain/Apply";
import type { CompositionOperation } from "@repo/domain/Plan";
import { Effect } from "effect";

type Entry = Extract<CompositionOperation, { _tag: "env-example" }>;

const exampleIntro =
  "# Copy to .env for local development. Keep real credentials out of Git.";

// A key-looking line inside a quoted multiline value belongs to the preceding assignment.
const closingQuote = (value: string, quote: string) => {
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && quote !== "'") i++;
    else if (value[i] === quote) return true;
  }

  return false;
};

const readExample = (
  contents: string,
  headings: ReadonlyMap<string, string>,
) => {
  const names = new Set<string>();
  const groupEnds = new Map<string, number>();
  let quote: string | undefined;
  let group: string | undefined;
  let offset = 0;

  for (const raw of contents.match(/[^\n]*\n|[^\n]+$/gu) ?? []) {
    const line = raw.replace(/\r?\n$/u, "");

    offset += raw.length;

    if (quote === undefined) {
      const heading = headings.get(line);

      if (heading !== undefined || line.trim() === "") group = heading;
    }

    if (group !== undefined) groupEnds.set(group, offset);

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

  return { names, groupEnds, quote };
};

const renderEntry = (entry: Entry, newline: string) => {
  const assignment = `${entry.commented ? "# " : ""}${entry.name}=${entry.value}`;

  return entry.comment === ""
    ? assignment
    : `# ${entry.comment}${newline}${assignment}`;
};

const appendBlocks = (
  contents: string,
  blocks: ReadonlyArray<string>,
  newline: string,
) => {
  if (blocks.length === 0) return contents;

  const blankLine = newline + newline;
  let separator = "";

  if (contents !== "" && !/\n[ \t]*\r?\n$/u.test(contents)) {
    separator = contents.endsWith("\n") ? newline : blankLine;
  }

  return contents + separator + blocks.join(blankLine) + newline;
};

/** @internal */
export const composeEnvExample = Effect.fnUntraced(function* (
  path: string,
  contents: string,
  entries: ReadonlyArray<Entry>,
) {
  const headings = new Map(
    entries.flatMap(({ group }) =>
      group === undefined ? [] : [[`# ${group}`, group] as const],
    ),
  );

  const { names, groupEnds, quote } = readExample(contents, headings);

  if (quote !== undefined) {
    return yield* new ApplyError({
      message: `Unclosed quoted value in ${path}.`,
    });
  }

  const newline = contents.includes("\r\n") ? "\r\n" : "\n";

  const missing = Map.groupBy(
    entries.filter(({ name }) => !names.has(name)),
    ({ group }) => group,
  );

  const blocks = contents === "" && headings.size > 0 ? [exampleIntro] : [];
  const insertions: Array<{ offset: number; text: string }> = [];

  for (const [group, members] of missing) {
    const assignments = members.map((entry) => renderEntry(entry, newline));

    if (group === undefined) {
      blocks.push(...assignments);
      continue;
    }

    const offset = groupEnds.get(group);
    const body = assignments.join(newline);

    if (offset === undefined) {
      blocks.push(`# ${group}${newline}${body}`);
      continue;
    }

    const separator = contents[offset - 1] === "\n" ? "" : newline;

    insertions.push({ offset, text: separator + body + newline });
  }

  for (const { offset, text } of insertions.sort(
    (a, b) => b.offset - a.offset,
  )) {
    contents = contents.slice(0, offset) + text + contents.slice(offset);
  }

  return appendBlocks(contents, blocks, newline);
});

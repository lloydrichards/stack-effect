import { ApplyError } from "@repo/domain/Apply";
import type {
  MarkdownIndexOperation,
  MarkdownSectionOperation,
} from "@repo/domain/Plan";
import { Effect, Order } from "effect";
import { Lexer, type Token, type Tokens } from "marked";

/** @internal */
export const guideSeed = (title: string) => `# ${title}\n\n`;

const isHeading = (token: Token): token is Tokens.Heading =>
  token.type === "heading";

const isSectionHeading = (token: Token): token is Tokens.Heading =>
  isHeading(token) && token.depth === 2;

const headingLabel = (heading: string) => `## ${heading}`;

const hasLegacyMarkers = (tokens: ReadonlyArray<Token>) =>
  tokens.some(
    (token) =>
      token.type === "html" &&
      /^ {0,3}<!--[ \t]*stack-effect:/u.test(token.raw),
  );

const markdownTokens = (text: string) => {
  // Check whether a new heading would be swallowed by an unclosed fence or HTML block.
  const boundary = "## End of document";
  const tokens = Lexer.lex(text + "\n\n" + boundary, { gfm: false });
  const last = tokens.pop();

  return last?.type === "heading" && last.raw === boundary ? tokens : undefined;
};

const readMarkdown = Effect.fnUntraced(function* (text: string) {
  const tokens = markdownTokens(text);

  if (tokens === undefined)
    return yield* new ApplyError({
      message: "The Markdown ends in an unclosed code fence or HTML block.",
    });

  if (hasLegacyMarkers(tokens))
    return yield* new ApplyError({
      message: "The file uses the previous Stack Effect guide format.",
    });

  return tokens;
});

// The lexer normalizes line endings. Edit at line starts in the original document.
const lineOffsets = (text: string) => [
  0,
  ...Array.from(text.matchAll(/\r\n|[\r\n]/gu), (m) => m.index + m[0].length),
];

const lineBreaks = (raw: string) => raw.split("\n").length - 1;
const lineEnding = (text: string) => text.match(/\r\n|[\r\n]/u)?.[0] ?? "\n";

const bySectionId = Order.mapInput(
  Order.String,
  (section: { sectionId: string }) => section.sectionId,
);

const withLineNumbers = <T extends { raw: string }>(
  tokens: ReadonlyArray<T>,
  start = 0,
) => {
  let line = start;

  return tokens.map((token) => {
    const located = { token, line };

    line += lineBreaks(token.raw);

    return located;
  });
};

/** @internal */
export const sectionHeading = (contents: string) => {
  const tokens = markdownTokens(contents);
  const first = tokens?.find((token) => token.type !== "space");

  return tokens !== undefined &&
    first !== undefined &&
    isSectionHeading(first) &&
    first.text !== "" &&
    /^ {0,3}##[ \t]/u.test(first.raw) &&
    tokens.every(
      (token) => token === first || !isHeading(token) || token.depth > 2,
    ) &&
    !hasLegacyMarkers(tokens)
    ? first.text
    : undefined;
};

/** @internal */
export const indexHeading = (contents: string) => {
  const tokens = markdownTokens(contents);

  if (tokens === undefined || hasLegacyMarkers(tokens)) return undefined;

  const headings = tokens.filter(isSectionHeading);
  const last = headings.at(-1);

  return last !== undefined &&
    last.text !== "" &&
    headings.filter(({ text }) => text === last.text).length === 1
    ? last.text
    : undefined;
};

/** @internal */
export const composeMarkdown = Effect.fnUntraced(function* (
  text: string,
  guide: MarkdownSectionOperation,
) {
  const tokens = yield* readMarkdown(text);
  const titles = tokens.filter(isHeading).filter(({ depth }) => depth === 1);
  const first = tokens.find((token) => token.type !== "space");

  if (
    first === undefined ||
    !isHeading(first) ||
    first.depth !== 1 ||
    first.text !== guide.title ||
    titles.length !== 1
  )
    return yield* new ApplyError({
      message: `Expected the guide to begin with one "# ${guide.title}" heading.`,
    });

  const offsets = lineOffsets(text);

  const known = new Map(
    guide.headings.map(({ heading, sectionId }) => [heading, sectionId]),
  );

  const positions = new Map<string, number>();

  for (const { token, line } of withLineNumbers(tokens)) {
    if (!isSectionHeading(token)) continue;

    const sectionId = known.get(token.text);

    if (sectionId === undefined)
      return yield* new ApplyError({
        message: `Unrecognized guide heading "${headingLabel(token.text)}".`,
      });

    if (positions.has(sectionId))
      return yield* new ApplyError({
        message: `More than one heading identifies the guide section "${headingLabel(token.text)}".`,
      });

    positions.set(sectionId, offsets[line] ?? text.length);
  }

  const existing = Array.from(positions);

  const missing = guide.sections
    .filter(({ sectionId }) => !positions.has(sectionId))
    .toSorted(bySectionId);

  const insertions = Map.groupBy(
    missing,
    ({ sectionId }) =>
      existing.find(([id]) => id > sectionId)?.[1] ?? text.length,
  );

  const newline = lineEnding(text);

  for (const [offset, additions] of [...insertions].sort(([a], [b]) => b - a)) {
    const before = text.slice(0, offset);
    const missingLine = before.endsWith(newline) ? "" : newline;
    const gap = before.endsWith(newline + newline) ? "" : missingLine + newline;

    const blocks = additions.map(({ contents }) =>
      contents
        .replace(/(?:\r\n|[\r\n])+$/u, "")
        .replace(/\r\n|[\r\n]/gu, newline),
    );

    const suffix = offset < text.length ? newline : "";

    text =
      before +
      gap +
      blocks.join(newline + newline) +
      newline +
      suffix +
      text.slice(offset);
  }

  return text;
});

const guideLink = (guide: MarkdownIndexOperation["guides"][number]) =>
  `- [${guide.label}](${guide.path}) — ${guide.description}`;

const isList = (token: Token): token is Tokens.List => token.type === "list";
const isLink = (token: Token): token is Tokens.Link => token.type === "link";

const hasInlineTokens = (
  token: Token,
): token is Tokens.Text | Tokens.Paragraph =>
  token.type === "text" || token.type === "paragraph";

const linksInList = (list: Tokens.List, line: number) =>
  withLineNumbers(list.items, line).flatMap(({ token: item, line }) => {
    const first = item.tokens[0];

    const link =
      first !== undefined && hasInlineTokens(first)
        ? first.tokens?.find(isLink)
        : undefined;

    if (link === undefined) return [];
    const end = line + lineBreaks(item.raw) + (item.raw.endsWith("\n") ? 0 : 1);

    return [
      {
        start: line,
        end,
        path: link.href.replace(/^\.\//u, ""),
        raw: item.raw,
      },
    ];
  });

/** @internal */
export const composeIndex = Effect.fnUntraced(function* (
  text: string,
  index: MarkdownIndexOperation,
) {
  const tokens = yield* readMarkdown(text);

  const located = withLineNumbers(tokens);

  const sections = located.filter(
    ({ token }) => isSectionHeading(token) && token.text === index.heading,
  );

  const headingLocation = sections[0];

  if (headingLocation === undefined || sections.length !== 1) {
    return yield* new ApplyError({
      message: `Expected one "${headingLabel(index.heading)}" heading in the guide index. Found ${sections.length}.`,
    });
  }

  const nextHeading = located.find(
    ({ token, line }) =>
      isHeading(token) && token.depth <= 2 && line > headingLocation.line,
  );

  const sectionEnd = nextHeading?.line ?? Infinity;
  const guides = new Map(index.guides.map((guide) => [guide.path, guide]));

  const items = located
    .filter(({ line }) => line > headingLocation.line && line < sectionEnd)
    .flatMap(({ token, line }) =>
      isList(token) ? linksInList(token, line) : [],
    )
    .flatMap((link) => {
      const guide = guides.get(link.path);

      return guide === undefined ? [] : [{ ...link, guide }];
    });

  if (new Set(items.map(({ path }) => path)).size !== items.length)
    return yield* new ApplyError({
      message: "The guide index contains duplicate links to the same guide.",
    });

  const stale = items.filter(({ guide }) => !guide.installed);

  const edited = stale.find(
    ({ raw, guide }) => raw.replace(/\n$/u, "") !== guideLink(guide),
  );

  if (edited !== undefined) {
    return yield* new ApplyError({
      message: `The index link to missing guide "${edited.path}" was edited.`,
    });
  }

  const offsets = lineOffsets(text);

  const edits = stale.map(({ start, end }) => ({
    start: offsets[start] ?? text.length,
    end: offsets[end] ?? text.length,
    contents: "",
  }));

  const seen = new Set(items.map(({ guide }) => guide.path));
  const guideListEnd = items.at(-1)?.end;

  const missing = index.guides
    .filter((guide) => guide.installed && !seen.has(guide.path))
    .sort(bySectionId)
    .map(guideLink);

  if (missing.length > 0) {
    const newline = lineEnding(text);
    const start = offsets[guideListEnd ?? sectionEnd] ?? text.length;
    const before = text.slice(0, start);
    let gap = before.endsWith(newline) ? "" : newline;

    if (guideListEnd === undefined && !before.endsWith(newline + newline)) {
      gap += newline;
    }

    const after = text.slice(start);
    const suffix = guideListEnd === undefined && after !== "" ? newline : "";

    edits.push({
      start,
      end: start,
      contents: gap + missing.join(newline) + newline + suffix,
    });
  }

  for (const { start, end, contents } of edits.sort(
    (a, b) => b.start - a.start,
  )) {
    text = text.slice(0, start) + contents + text.slice(end);
  }

  return text;
});

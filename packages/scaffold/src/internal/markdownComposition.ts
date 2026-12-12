import { ApplyError } from "@repo/domain/Apply";
import type {
  MarkdownIndexOperation,
  MarkdownSectionOperation,
} from "@repo/domain/Plan";
import { Effect, Order } from "effect";
import { Lexer, type Token, type Tokens } from "marked";

const GUIDE_MARKER = "<!-- stack-effect:guide -->";

/** @internal */
export const guideSeed = (title: string) => `# ${title}\n\n${GUIDE_MARKER}\n`;

type GuideMarkers = {
  guideStart: number | undefined;
  openSection: string | undefined;
  positions: Map<string, number>;
};

const recordGuideMarker = (
  markers: GuideMarkers,
  line: string,
  offset: number,
) => {
  if (markers.guideStart === undefined) {
    if (line !== GUIDE_MARKER) return false;
    markers.guideStart = offset;

    return true;
  }

  const section =
    /^<!-- stack-effect:(section|end) ([a-z0-9]+(?:-[a-z0-9]+)*) -->$/u.exec(
      line,
    );

  if (section === null) return false;
  const [, kind, id = ""] = section;

  if (kind === "end") {
    if (markers.openSection !== id) return false;
    markers.openSection = undefined;

    return true;
  }

  if (markers.openSection !== undefined || markers.positions.has(id))
    return false;
  markers.positions.set(id, offset);
  markers.openSection = id;

  return true;
};

const markdownTokens = (text: string) => {
  // An unclosed literal block would swallow an appended section. Probe that boundary.
  const boundary = "<!-- stack-effect:guide-boundary -->";
  const tokens = Lexer.lex(text + "\n\n" + boundary, { gfm: false });
  const last = tokens.pop();

  return last?.type === "html" && last.raw === boundary ? tokens : undefined;
};

// The lexer normalizes line endings. Edit at line starts in the original document.
const lineOffsets = (text: string) => [
  0,
  ...Array.from(text.matchAll(/\r\n|[\r\n]/gu), (m) => m.index + m[0].length),
];

const lineBreaks = (raw: string) => raw.split("\n").length - 1;

const isIndexMarker = (raw: string) =>
  /^ {0,3}<!--[ \t]*stack-effect:/u.test(raw);

const sectionPositions = (text: string) => {
  const tokens = markdownTokens(text);

  if (tokens === undefined) return undefined;
  const lineStarts = lineOffsets(text);

  const markers: GuideMarkers = {
    guideStart: undefined,
    openSection: undefined,
    positions: new Map(),
  };

  let line = 0;
  let end = 0;

  for (const token of tokens) {
    if (token.type === "html" && isIndexMarker(token.raw)) {
      const offset = lineStarts[line];

      if (
        offset === undefined ||
        !recordGuideMarker(markers, token.raw.trim(), offset)
      )
        return undefined;

      end = lineStarts[line + 1] ?? text.length;
    }

    line += lineBreaks(token.raw);
  }

  return markers.guideStart !== undefined && markers.openSection === undefined
    ? { sections: markers.positions, guideStart: markers.guideStart, end }
    : undefined;
};

const bySectionId = Order.mapInput(
  Order.String,
  (section: { sectionId: string }) => section.sectionId,
);

type SectionBody = Pick<MarkdownSectionOperation, "sectionId" | "contents">;

const renderSection = ({ sectionId, contents }: SectionBody, newline: string) =>
  [
    `<!-- stack-effect:section ${sectionId} -->`,
    "",
    contents.replace(/(?:\r?\n)+$/u, "").replace(/\r?\n/gu, newline),
    "",
    `<!-- stack-effect:end ${sectionId} -->`,
  ].join(newline);

/** Check the rendered delimiters too: an unclosed fence can hide the end marker. @internal */
export const validSection = (section: MarkdownSectionOperation) =>
  sectionPositions(
    guideSeed(section.title) + "\n" + renderSection(section, "\n"),
  ) !== undefined;

/** @internal */
export const composeMarkdown = Effect.fnUntraced(function* (
  path: string,
  text: string,
  sections: ReadonlyArray<SectionBody>,
) {
  const positions = sectionPositions(text);

  if (positions === undefined) {
    return yield* new ApplyError({
      message: `Cannot identify managed Markdown sections in ${path}.`,
    });
  }

  const missing = sections
    .filter(({ sectionId }) => !positions.sections.has(sectionId))
    .sort(bySectionId);

  const existing = Array.from(positions.sections);

  const insertions = Map.groupBy(
    missing,
    ({ sectionId }) =>
      existing.find(([id]) => id > sectionId)?.[1] ?? text.length,
  );

  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  let start = 0;
  let result = "";

  for (const [offset, additions] of insertions) {
    result += text.slice(start, offset);

    const blocks = additions.map((section) => renderSection(section, newline));

    if (offset === text.length && !result.endsWith(newline + newline)) {
      result += result.endsWith(newline) ? newline : newline + newline;
    }

    result += blocks.join(newline + newline) + newline;

    if (offset < text.length) result += newline;
    start = offset;
  }

  return result + text.slice(start);
});

const guideLink = (guide: MarkdownIndexOperation["guides"][number]) =>
  `- [${guide.label}](${guide.path}) — ${guide.description}`;

const isList = (token: Token): token is Tokens.List => token.type === "list";
const isLink = (token: Token): token is Tokens.Link => token.type === "link";

const hasInlineTokens = (
  token: Token,
): token is Tokens.Text | Tokens.Paragraph =>
  token.type === "text" || token.type === "paragraph";

const matchesHeading = (token: Token, heading: string) =>
  token.type === "heading" && token.raw.trimEnd() === heading;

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

const composeLinkedIndex = Effect.fnUntraced(function* (
  path: string,
  text: string,
  index: MarkdownIndexOperation,
  heading: string,
) {
  const tokens = markdownTokens(text);

  if (
    tokens === undefined ||
    tokens.some((token) => token.type === "html" && isIndexMarker(token.raw))
  ) {
    return yield* new ApplyError({
      message: `Cannot identify the Markdown index in ${path}.`,
    });
  }

  const located = withLineNumbers(tokens);

  const sections = located.filter(({ token }) =>
    matchesHeading(token, heading),
  );

  const headingLocation = sections[0];

  if (headingLocation === undefined || sections.length !== 1) {
    return yield* new ApplyError({
      message: `Cannot identify the Markdown index in ${path}.`,
    });
  }

  const nextHeading = located.find(
    ({ token, line }) =>
      token.type === "heading" && line > headingLocation.line,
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

  const stale = items.filter(({ guide }) => !guide.installed);

  if (
    stale.some(({ raw, guide }) => raw.replace(/\n$/u, "") !== guideLink(guide))
  ) {
    return yield* new ApplyError({
      message: `The removed guide has an edited index entry in ${path}.`,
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
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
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

/** @internal */
export const composeIndex = Effect.fnUntraced(function* (
  path: string,
  text: string,
  index: MarkdownIndexOperation,
) {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const heading = Lexer.lex(index.guideSection, { gfm: false })[0];
  let positions = sectionPositions(text);

  if (positions === undefined) {
    const tokens = Lexer.lex(text, { gfm: false });

    const hasHeading =
      heading?.type === "heading" &&
      tokens.some((token) => matchesHeading(token, heading.raw.trimEnd()));

    if (hasHeading) {
      return yield* composeLinkedIndex(
        path,
        text,
        index,
        heading.raw.trimEnd(),
      );
    }

    const recognized = tokens.some(
      (token) =>
        token.type === "paragraph" &&
        index.previousParagraphs.includes(token.raw.trimEnd()),
    );

    if (recognized) {
      const gap = text.endsWith(newline) ? newline : newline + newline;

      text += gap + index.guideSection.replace(/\n/gu, newline);
      positions = sectionPositions(text);
    }
  }

  if (positions === undefined) {
    return yield* new ApplyError({
      message: `Cannot identify the Markdown index in ${path}.`,
    });
  }

  if (positions.sections.size === 0 && heading?.type === "heading") {
    const plain =
      text.slice(0, positions.guideStart) + text.slice(positions.end);

    if (
      Lexer.lex(plain, { gfm: false }).some((token) =>
        matchesHeading(token, heading.raw.trimEnd()),
      )
    ) {
      return yield* composeLinkedIndex(
        path,
        plain,
        index,
        heading.raw.trimEnd(),
      );
    }
  }

  const entries = index.guides.map((guide) => ({
    installed: guide.installed,
    sectionId: guide.sectionId,
    contents: guideLink(guide),
  }));

  // Keep new links above any personal notes following the index's last marker.
  const trailingNotes = text.slice(positions.end);
  text = text.slice(0, positions.end);

  // Remove from the end so the original offsets remain valid throughout the edit.
  const stale = entries
    .flatMap((entry) => {
      const start = positions.sections.get(entry.sectionId);

      return entry.installed || start === undefined ? [] : [{ entry, start }];
    })
    .sort((a, b) => b.start - a.start);

  for (const { entry, start } of stale) {
    const block = renderSection(entry, newline);

    if (!text.startsWith(block, start)) {
      return yield* new ApplyError({
        message: `The removed guide has an edited index entry in ${path}.`,
      });
    }

    text =
      text.slice(0, start) +
      text.slice(start + block.length).replace(/^(?:\r?\n){1,2}/u, "");
  }

  const updated = yield* composeMarkdown(
    path,
    text,
    entries.filter((entry) => entry.installed),
  );

  return updated + trailingNotes;
});

/** Copy the template's final guide heading and introduction when adopting its predecessor. @internal */
export const indexGuideSection = (contents: string) => {
  const tokens = Lexer.lex(contents, { gfm: false });

  const marker = tokens.findIndex(
    (token) => token.type === "html" && token.raw.trim() === GUIDE_MARKER,
  );

  const before = tokens
    .slice(0, marker)
    .filter((token) => token.type !== "space");

  const last = before.at(-1);
  const intro = last?.type === "paragraph" ? last.raw.trimEnd() : undefined;
  const heading = before.at(intro === undefined ? -1 : -2);

  if (heading?.type !== "heading" || !/^ {0,3}#{2,6}[ \t]/u.test(heading.raw))
    return GUIDE_MARKER + "\n";

  return (
    [
      heading.raw.trimEnd(),
      ...(intro === undefined ? [] : [intro]),
      GUIDE_MARKER,
    ].join("\n\n") + "\n"
  );
};

/** @internal */
export const validIndexSeed = (contents: string) =>
  sectionPositions(contents)?.sections.size === 0;

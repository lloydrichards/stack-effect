import { ApplyError } from "@repo/domain/Apply";
import type { MarkdownSectionOperation } from "@repo/domain/Plan";
import { Effect, Order } from "effect";
import { Lexer } from "marked";

const GUIDE_MARKER = "<!-- stack-effect:guide -->";

/** @internal */
export const guideSeed = (title: string) => `# ${title}\n\n${GUIDE_MARKER}\n`;

type GuideMarkers = {
  hasGuide: boolean;
  openSection: string | undefined;
  positions: Map<string, number>;
};

const recordGuideMarker = (
  markers: GuideMarkers,
  line: string,
  offset: number,
) => {
  if (!markers.hasGuide) {
    markers.hasGuide = line === GUIDE_MARKER;

    return markers.hasGuide;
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

const sectionPositions = (text: string) => {
  // An unclosed literal block would swallow an appended section. Probe that boundary.
  const boundary = "<!-- stack-effect:guide-boundary -->";
  const tokens = Lexer.lex(text + "\n\n" + boundary, { gfm: false });
  const last = tokens.pop();

  if (last?.type !== "html" || last.raw !== boundary) return undefined;

  // The lexer normalizes line endings. Insert at line starts in the original document.
  const lineStarts = [
    0,
    ...Array.from(text.matchAll(/\r\n|[\r\n]/gu), (m) => m.index + m[0].length),
  ];

  const markers: GuideMarkers = {
    hasGuide: false,
    openSection: undefined,
    positions: new Map(),
  };

  let line = 0;

  for (const token of tokens) {
    if (
      token.type === "html" &&
      /^ {0,3}<!--[ \t]*stack-effect:/u.test(token.raw)
    ) {
      const offset = lineStarts[line];

      if (
        offset === undefined ||
        !recordGuideMarker(markers, token.raw.trim(), offset)
      )
        return undefined;
    }

    line += token.raw.split("\n").length - 1;
  }

  return markers.hasGuide && markers.openSection === undefined
    ? markers.positions
    : undefined;
};

const bySectionId = Order.mapInput(
  Order.String,
  (section: MarkdownSectionOperation) => section.sectionId,
);

const renderSection = (
  { sectionId, contents }: MarkdownSectionOperation,
  newline: string,
) =>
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
  sections: ReadonlyArray<MarkdownSectionOperation>,
) {
  const positions = sectionPositions(text);

  if (positions === undefined) {
    return yield* new ApplyError({
      message: `Cannot identify managed Markdown sections in ${path}.`,
    });
  }

  const missing = sections
    .filter(({ sectionId }) => !positions.has(sectionId))
    .sort(bySectionId);

  const existing = Array.from(positions);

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

import { ApplyError } from "@repo/domain/Apply";
import type { MarkdownSectionOperation } from "@repo/domain/Plan";
import { Effect, Order } from "effect";

const GUIDE_MARKER = "<!-- stack-effect:guide -->";

/** @internal */
export const guideSeed = (title: string) => `# ${title}\n\n${GUIDE_MARKER}\n`;

const nextFence = (
  open: string | undefined,
  delimiter: string,
  line: string,
) => {
  if (open !== undefined) {
    return line === delimiter && delimiter.startsWith(open) ? undefined : open;
  }

  // A backtick fence cannot have another backtick in its info string.
  const info = line.slice(delimiter.length);

  return delimiter.startsWith("`") && info.includes("`")
    ? undefined
    : delimiter;
};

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

// Only standalone comments outside fenced examples belong to the scaffold.
const sectionPositions = (text: string) => {
  const markers: GuideMarkers = {
    hasGuide: false,
    openSection: undefined,
    positions: new Map(),
  };

  let fence: string | undefined;

  for (const match of text.matchAll(
    /^ {0,3}(?:`{3,}|~{3,}|<!--[ \t]*stack-effect:)[^\r\n]*/gmu,
  )) {
    const line = match[0].trim();
    const delimiter = /^(`{3,}|~{3,})/u.exec(line)?.[0];

    if (delimiter !== undefined) {
      fence = nextFence(fence, delimiter, line);
    } else if (
      fence === undefined &&
      !recordGuideMarker(markers, line, match.index)
    ) {
      return undefined;
    }
  }

  return markers.hasGuide &&
    markers.openSection === undefined &&
    fence === undefined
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

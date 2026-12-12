import { ApplyError } from "@repo/domain/Apply";
import type {
  MarkdownIndexOperation,
  MarkdownSectionOperation,
} from "@repo/domain/Plan";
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
  let end = 0;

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

      end = lineStarts[line + 1] ?? text.length;
    }

    line += token.raw.split("\n").length - 1;
  }

  return markers.hasGuide && markers.openSection === undefined
    ? { sections: markers.positions, end }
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

/** @internal */
export const composeIndex = Effect.fnUntraced(function* (
  path: string,
  text: string,
  index: MarkdownIndexOperation,
) {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  let positions = sectionPositions(text);

  if (positions === undefined) {
    const recognized = Lexer.lex(text, { gfm: false }).some(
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

  const entries = index.guides.map((guide) => ({
    installed: guide.installed,
    sectionId: guide.sectionId,
    contents: `- [${guide.label}](${guide.path}) — ${guide.description}`,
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

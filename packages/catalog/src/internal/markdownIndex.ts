import { type CatalogDocument, Contribution } from "@repo/domain/Catalog";
import { Lexer, type Token, type Tokens } from "marked";

const guideMarker = "<!-- stack-effect:guide -->";

const isGuideMarker = (token: Token) =>
  token.type === "html" && token.raw.trim() === guideMarker;

const isReservedMarker = (token: Token) =>
  token.type === "html" && /^ {0,3}<!--[ \t]*stack-effect:/u.test(token.raw);

const isIndexHeading = (token: Token): token is Tokens.Heading =>
  token.type === "heading" && token.depth === 2;

const seedTokens = (contents: string) => {
  // Verify that a heading added after the seed would not land in an open block.
  const end = "## End of catalog index";
  const tokens = Lexer.lex(`${contents}\n\n${end}`, { gfm: false });

  return tokens.pop()?.raw === end ? tokens : undefined;
};

const availableIndexHeading = (headings: ReadonlyArray<Tokens.Heading>) => {
  const names = new Set(headings.map(({ text }) => text));
  let heading = "Guides";
  let suffix = 2;

  while (names.has(heading)) {
    heading = `Guides ${suffix}`;
    suffix += 1;
  }

  return heading;
};

const withoutTrailingNewlines = (text: string) => text.replace(/[\r\n]+$/u, "");

/**
 * Compile a catalog index template into a plain Markdown seed and an anchor.
 *
 * @internal
 */
export const readMarkdownIndexSeed = (contents: string) => {
  const tokens = seedTokens(contents);

  if (tokens === undefined) return undefined;

  const headings = tokens.filter(isIndexHeading);
  const reserved = tokens.filter(isReservedMarker);
  const [marker] = reserved;

  if (marker === undefined) {
    const heading = headings.at(-1);

    return heading !== undefined &&
      heading.text !== "" &&
      headings.filter(({ text }) => text === heading.text).length === 1
      ? { contents, heading: heading.text }
      : undefined;
  }

  if (reserved.length !== 1 || !isGuideMarker(marker)) return undefined;

  const before = tokens.slice(0, tokens.indexOf(marker));
  const previous = before.filter((token) => token.type !== "space");
  const anchor = previous.at(previous.at(-1)?.type === "paragraph" ? -2 : -1);
  const prefix = before.map(({ raw }) => raw).join("");

  const suffix = contents
    .replace(/\r\n?/gu, "\n")
    .slice(prefix.length + marker.raw.length);

  if (
    anchor !== undefined &&
    isIndexHeading(anchor) &&
    anchor.text !== "" &&
    headings.filter(({ text }) => text === anchor.text).length === 1
  )
    return {
      contents:
        suffix === ""
          ? withoutTrailingNewlines(prefix) + "\n"
          : prefix + suffix,
      heading: anchor.text,
    };

  const heading = availableIndexHeading(headings);

  const intro = withoutTrailingNewlines(prefix);
  const body = [intro, `## ${heading}`, suffix].filter(Boolean).join("\n\n");

  return { contents: body.endsWith("\n") ? body : body + "\n", heading };
};

const formatV1Index = (contribution: Contribution): Contribution => {
  if (!Contribution.guards["markdown-index"](contribution)) return contribution;

  const seed = readMarkdownIndexSeed(contribution.contents);

  // Keep legacy templates verbatim. Plain templates get a marker only on the wire.
  return seed?.contents === contribution.contents
    ? {
        ...contribution,
        contents: `${withoutTrailingNewlines(seed.contents)}\n\n${guideMarker}\n`,
      }
    : contribution;
};

const formatDefinition = <
  T extends { readonly contributions: ReadonlyArray<Contribution> },
>(
  definition: T,
): T => ({
  ...definition,
  contributions: definition.contributions.map(formatV1Index),
});

/**
 * Retain the v1 index seed format for readers released before plain Markdown composition.
 *
 * @internal
 */
export const withV1MarkdownIndexMarkers = (
  document: CatalogDocument,
): CatalogDocument => ({
  ...document,
  targets: document.targets.map(formatDefinition),
  modules: document.modules.map(formatDefinition),
});

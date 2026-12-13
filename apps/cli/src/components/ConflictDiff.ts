import { TextDiff } from "effect";
import { Ansi, Box } from "effect-boxes";

const lineStyles = {
  Equal: { prefix: " ", style: Ansi.dim },
  Delete: { prefix: "-", style: Ansi.red },
  Insert: { prefix: "+", style: Ansi.green },
} as const;

// Marks the carriage return of a CRLF line, which would otherwise render like an LF line.
const CARRIAGE_RETURN = "␍";
const BYTE_ORDER_MARK = "⟨BOM⟩";
const NO_NEWLINE = "\\ No newline at end of file";

// Mirrors `diff -u`: a hunk header counts lines from 1, and an empty side keeps its 0-based start.
const hunkRange = (start: number, count: number) =>
  count === 0 ? `${start},0` : `${start + 1},${count}`;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const chunksOf = function* (text: string, size: number) {
  let chunk = "";
  let columns = 0;

  for (const { segment } of graphemes.segment(text)) {
    const width = Box.char(segment).cols;

    if (columns > 0 && columns + width > size) {
      yield chunk;
      chunk = "";
      columns = 0;
    }

    chunk += segment;
    columns += width;
  }

  yield chunk;
};

// The prompt clips rows wider than its viewport, so a long line wraps onto prefixed continuation rows.
const diffRows = ({ _tag, text }: TextDiff.HunkLine, width: number) => {
  const { prefix, style } = lineStyles[_tag];
  const crlf = text.endsWith("\r\n");
  const original = text.replace(/\r?\n$/, "").replace(/\r/gu, CARRIAGE_RETURN);

  const body =
    _tag === "Equal"
      ? original
      : original
          .replace(/^\uFEFF/u, BYTE_ORDER_MARK)
          .replace(/\t/gu, "⇥")
          .replace(/ +$/u, (spaces) => "␠".repeat(spaces.length));

  const chunks = Array.from(
    chunksOf(
      crlf ? `${body}${CARRIAGE_RETURN}` : body,
      Math.max(width - prefix.length, 1),
    ),
  );

  const rows = chunks.map((chunk, i) =>
    crlf && i === chunks.length - 1
      ? Box.hcat(
          [
            Box.text(
              `${prefix}${chunk.slice(0, -CARRIAGE_RETURN.length)}`,
            ).pipe(Box.annotate(style)),
            Box.text(CARRIAGE_RETURN).pipe(Box.annotate(Ansi.dim)),
          ],
          Box.top,
        )
      : Box.text(`${prefix}${chunk}`).pipe(Box.annotate(style)),
  );

  return text.endsWith("\n")
    ? rows
    : [...rows, Box.text(NO_NEWLINE).pipe(Box.annotate(Ansi.dim))];
};

/**
 * Renders the change an override would make to a conflicted file.
 *
 * NOTE: `TextDiff` is experimental in Effect, so the CLI keeps every use of it here.
 */
export const ConflictDiff = ({
  path,
  current,
  overridden,
  width,
}: {
  path: string;
  /** The repository file as captured by Plan; absent when the path holds no file. */
  current: string | undefined;
  /** The file Apply would write on override; absent when override leaves it unchanged. */
  overridden: string | undefined;
  /** The widest row the prompt shows; longer diff rows wrap. */
  width: number;
}) => {
  const hunks =
    overridden === undefined
      ? []
      : TextDiff.hunks(TextDiff.lines(current ?? "", overridden));

  if (hunks.length === 0) {
    return Box.text(`Override leaves ${path} unchanged.`).pipe(
      Box.annotate(Ansi.dim),
    );
  }

  return Box.vcat(
    [
      Box.text(`--- ${path}`).pipe(Box.annotate(Ansi.bold)),
      Box.text(`+++ ${path} (override)`).pipe(Box.annotate(Ansi.bold)),
      ...hunks.flatMap(
        ({ beforeStart, beforeLines, afterStart, afterLines, lines }) => [
          Box.text(
            `@@ -${hunkRange(beforeStart, beforeLines)} +${hunkRange(afterStart, afterLines)} @@`,
          ).pipe(Box.annotate(Ansi.cyan)),
          ...lines.flatMap((line) => diffRows(line, width)),
        ],
      ),
    ],
    Box.left,
  );
};

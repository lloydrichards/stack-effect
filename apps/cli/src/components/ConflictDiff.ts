import { TextDiff } from "effect";
import { Ansi, Box } from "effect-boxes";

const lineStyles = {
  Equal: { prefix: " ", style: Ansi.dim },
  Delete: { prefix: "-", style: Ansi.red },
  Insert: { prefix: "+", style: Ansi.green },
} as const;

// Mirrors `diff -u`: a hunk header counts lines from 1, and an empty side keeps its 0-based start.
const hunkRange = (start: number, count: number) =>
  count === 0 ? `${start},0` : `${start + 1},${count}`;

/**
 * Renders the change an override would make to a conflicted file.
 *
 * NOTE: `TextDiff` is experimental in Effect, so the CLI keeps every use of it here.
 */
export const ConflictDiff = ({
  path,
  current,
  overridden,
}: {
  path: string;
  /** The repository file as captured by Plan; absent when the path holds no file. */
  current: string | undefined;
  /** The file Apply would write on override; absent when override leaves it unchanged. */
  overridden: string | undefined;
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
          ...lines.map(({ _tag, text }) =>
            Box.text(
              `${lineStyles[_tag].prefix}${text.replace(/\r?\n$/, "")}`,
            ).pipe(Box.annotate(lineStyles[_tag].style)),
          ),
        ],
      ),
    ],
    Box.left,
  );
};

import { Panel } from "@repo/tui";
import { Ansi, Box, Container } from "effect-boxes";

const panelChrome = 4;

const displayWidth = (text: string) => Box.cols(Box.line(text));

const splitByWidth = (word: string, width: number): string[] => {
  const chunks: string[] = [];
  let current = "";

  for (const ch of Array.from(word)) {
    const next = current + ch;

    if (current.length > 0 && displayWidth(next) > width) {
      chunks.push(current);
      current = ch;
    } else {
      current = next;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
};

const wrapLine = (line: string, width: number): string[] => {
  if (line.length === 0 || displayWidth(line) <= width) {
    return [line];
  }

  const tokens = line.match(/\s+|\S+/g) ?? [""];
  const lines: string[] = [];
  let current = "";
  let pendingSpace = "";

  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      pendingSpace =
        current.length === 0 && lines.length > 0 ? "" : pendingSpace + token;
      continue;
    }

    const candidate = current + pendingSpace + token;

    if (displayWidth(candidate) <= width) {
      current = candidate;
      pendingSpace = "";
      continue;
    }

    if (current.length > 0) {
      lines.push(current);
      current = "";
    }

    pendingSpace = "";

    if (displayWidth(token) <= width) {
      current = token;
    } else {
      const chunks = splitByWidth(token, width);
      lines.push(...chunks.slice(0, -1));
      current = chunks.at(-1) ?? "";
    }
  }

  if (current.length > 0 || lines.length === 0) {
    lines.push(current);
  }

  return lines;
};

const wrapText = (text: string, width: number) =>
  text
    .split(/\r?\n/)
    .flatMap((line) => wrapLine(line, width))
    .join("\n");

const sectionTitle = (title: string, width: number) =>
  Box.text(wrapText(title, width)).pipe(
    Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)),
  );

const listItem = (
  marker: Box.Box<Ansi.AnsiStyle>,
  text: string,
  width: number,
  annotation?: typeof Ansi.dim,
) => {
  const bodyWidth = Math.max(width - Box.cols(marker) - 1, 1);
  const body = Box.text(wrapText(text, bodyWidth));

  return Box.hsep(
    [
      marker,
      annotation === undefined ? body : body.pipe(Box.annotate(annotation)),
    ],
    1,
    Box.top,
  );
};

export const NextStepsPreview = ({
  skippedScripts,
  steps,
}: {
  skippedScripts: ReadonlyArray<{ label: string; command: string }>;
  steps: ReadonlyArray<string>;
}) => {
  if (skippedScripts.length === 0 && steps.length === 0) {
    return Box.text("");
  }

  const terminalWidth = process.stdout.columns ?? 80;

  return Container.make({ width: terminalWidth, padding: [0, 2] }, (ctx) => {
    const contentWidth = Math.max(ctx.innerWidth - panelChrome, 1);
    const sections: Box.Box<Ansi.AnsiStyle>[] = [];

    if (skippedScripts.length > 0) {
      const items = skippedScripts.map((s) =>
        listItem(
          Box.text("\u2022").pipe(Box.annotate(Ansi.yellow)),
          s.command,
          contentWidth,
          Ansi.dim,
        ),
      );

      sections.push(
        Box.vsep(
          [sectionTitle("Skipped Scripts", contentWidth), ...items],
          0,
          Box.left,
        ),
      );
    }

    if (steps.length > 0) {
      const items = steps.map((step, i) =>
        listItem(
          Box.text(`${i + 1}.`).pipe(Box.annotate(Ansi.cyan)),
          step,
          contentWidth,
        ),
      );

      sections.push(
        Box.vsep(
          [sectionTitle("Next Steps", contentWidth), ...items],
          0,
          Box.left,
        ),
      );
    }

    const panels = sections.map((section, i) => {
      const isFirst = i === 0;
      const isLast = i === sections.length - 1;

      return section.pipe(
        Box.minWidth(contentWidth),
        Panel.make({
          padding: Box.pad(0, 1),
          border: Box.border("rounded", {
            annotation: Ansi.dim,
            sides: { top: isFirst, bottom: isLast },
          }),
        }),
      );
    });

    const footer = Box.text(
      wrapText(
        "Add modules with 'stack-effect add' or explore available options with 'stack-effect graph'",
        ctx.innerWidth,
      ),
    ).pipe(Box.annotate(Ansi.dim));

    return Box.vsep([Box.vcat(panels, Box.left), footer], 1, Box.left).pipe(
      Box.moveDown(1),
    );
  });
};

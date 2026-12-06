import { Panel } from "@repo/tui";
import { Ansi, Box, Container } from "effect-boxes";

const sectionTitle = (title: string) =>
  Box.text(title).pipe(Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)));

const panelChrome = 4;

const breakLongWords = (text: string, width: number) =>
  text
    .split(" ")
    .flatMap((word) => {
      const chars = Array.from(word);

      return chars.length <= width
        ? [word]
        : Array.from({ length: Math.ceil(chars.length / width) }, (_, i) =>
            chars.slice(i * width, (i + 1) * width).join(""),
          );
    })
    .join(" ");

const listItem = (
  marker: Box.Box<Ansi.AnsiStyle>,
  text: string,
  width: number,
  annotation?: typeof Ansi.dim,
) => {
  const bodyWidth = Math.max(width - Box.cols(marker) - 1, 1);
  const body = Box.para(breakLongWords(text, bodyWidth), Box.left, bodyWidth);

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
        Box.vsep([sectionTitle("Skipped Scripts"), ...items], 0, Box.left),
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
        Box.vsep([sectionTitle("Next Steps"), ...items], 0, Box.left),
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

    const footer = Box.para(
      "Add modules with 'stack-effect add' or explore available options with 'stack-effect graph'",
      Box.left,
      ctx.innerWidth,
    ).pipe(Box.annotate(Ansi.dim));

    return Box.vsep([Box.vcat(panels, Box.left), footer], 1, Box.left).pipe(
      Box.moveDown(1),
    );
  });
};

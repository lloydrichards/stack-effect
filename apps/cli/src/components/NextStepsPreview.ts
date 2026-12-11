import { Panel } from "@repo/tui";
import { Ansi, Box, Container, Flex } from "effect-boxes";

const panelChrome = 4;

const sectionTitle = (title: string, width: number) =>
  Box.para(title, Box.left, width).pipe(
    Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)),
  );

export const NextStepsPreview = ({
  skippedScripts,
  steps,
  width: terminalWidth = 80,
}: {
  skippedScripts: ReadonlyArray<{ label: string; command: string }>;
  steps: ReadonlyArray<string>;
  width?: number | undefined;
}) => {
  if (skippedScripts.length === 0 && steps.length === 0) {
    return Box.text("");
  }

  return Container.make({ width: terminalWidth, padding: [0, 2] }, (ctx) => {
    const contentWidth = Math.max(ctx.innerWidth - panelChrome, 1);
    const sections: Array<Box.Box<Ansi.AnsiStyle>> = [];

    if (skippedScripts.length > 0) {
      const items = skippedScripts.map((s) =>
        Flex.row(
          [
            Flex.fixed(Box.text("\u2022").pipe(Box.annotate(Ansi.yellow))),
            Flex.fill((w) =>
              Box.para(s.command, Box.left, w).pipe(Box.annotate(Ansi.dim)),
            ),
          ],
          contentWidth,
          { gap: 1 },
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
        Flex.row(
          [
            Flex.fixed(Box.text(`${i + 1}.`).pipe(Box.annotate(Ansi.cyan))),
            Flex.fill((w) => Box.para(step, Box.left, w)),
          ],
          contentWidth,
          { gap: 1 },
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

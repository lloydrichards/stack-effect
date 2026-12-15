import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import {
  CodeSurface,
  CodeSurfaceFooter,
} from "~/components/atoms/code-surface";
import {
  highlightSource,
  type HighlightedSource,
} from "~/lib/syntax-highlighter";

/** Use line numbers for reference and wrap long lines in a narrow preview. */
const meta = {
  title: "atoms/CodeSurface",
  component: CodeSurface,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { className: "max-w-sm", lineNumbers: true, wrap: true },
  argTypes: {
    children: { control: false },
    highlightedSource: { control: false },
  },
  render: function RenderCodeSurface(args) {
    const [highlightedSource, setHighlightedSource] =
      useState<HighlightedSource>([]);

    useEffect(() => {
      const source = [
        "export const config = {",
        '  name: "stack-effect-workspace-with-a-long-project-name",',
        '  runtime: "bun",',
        "};",
      ];

      highlightSource("config.ts", source.join("\n"))
        .then(setHighlightedSource)
        .catch(reportError);
    }, []);

    const surface = (
      <CodeSurface {...args} highlightedSource={highlightedSource} />
    );

    if (args.variant !== "embedded") return surface;

    return (
      <div className="max-w-sm rounded-sm border border-code-block-border bg-code-block">
        {surface}
        <CodeSurfaceFooter>
          <span className="font-mono text-xs">config.ts</span>
          <span className="text-xs">{highlightedSource.length} lines</span>
        </CodeSurfaceFooter>
      </div>
    );
  },
} satisfies Meta<typeof CodeSurface>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Highlight source and enable line numbers and wrapping. Toggle Wrap to compare how the long line fits. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await canvas.findByText(
      '"stack-effect-workspace-with-a-long-project-name"',
    );
  },
};

/** Let a surrounding panel supply the background and border. */
export const Embedded: Story = {
  args: { variant: "embedded" },
};

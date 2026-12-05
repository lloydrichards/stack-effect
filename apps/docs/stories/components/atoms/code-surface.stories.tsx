import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { CodeSurface } from "~/components/atoms/code-surface";
import {
  highlightSource,
  type HighlightedSource,
} from "~/lib/syntax-highlighter";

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
      ].join("\n");

      highlightSource("config.ts", source)
        .then(setHighlightedSource)
        .catch(reportError);
    }, []);

    return <CodeSurface {...args} highlightedSource={highlightedSource} />;
  },
} satisfies Meta<typeof CodeSurface>;

export default meta;

/** Highlight source and enable line numbers and wrapping. Toggle Wrap to compare how the long line fits. */
export const Default: StoryObj<typeof meta> = {
  play: async ({ canvas }) => {
    await canvas.findByText(
      '"stack-effect-workspace-with-a-long-project-name"',
    );
  },
};

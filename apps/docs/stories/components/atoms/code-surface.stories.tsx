import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeSurface } from "~/components/atoms/code-surface";
import { highlightSource } from "~/lib/syntax-highlighter";

const source = [
  "export const config = {",
  '  name: "stack-effect-workspace-with-a-long-project-name",',
  '  runtime: "bun",',
  "};",
].join("\n");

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
  loaders: [
    async () => ({
      highlightedSource: await highlightSource("config.ts", source),
    }),
  ],
  render: (args, { loaded }) => {
    const surfaceProps = {
      ...args,
      highlightedSource: loaded["highlightedSource"],
    };

    return <CodeSurface {...surfaceProps} />;
  },
} satisfies Meta<typeof CodeSurface>;

export default meta;

/** Pass the tokens from the story loader to CodeSurface. Toggle Wrap to compare how the long line fits. */
export const Default: StoryObj<typeof meta> = {};

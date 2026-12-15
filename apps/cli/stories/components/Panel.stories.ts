import { Panel, PromptChrome } from "@repo/tui";
import { Box } from "effect-boxes";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: { message: "Review the generated files" },
  render: ({ message }) =>
    Panel.make(Box.text(message), { padding: Box.pad(0, 1) }),
});

export const Default = meta.story({});

/** A prompt uses a single left border to separate it from previous output. */
export const Prompt = meta.story({
  args: { message: "Apply changes?" },
  render: ({ message }) => Box.text(message).pipe(PromptChrome()),
});

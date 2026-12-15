import { Hint, KeyBinding } from "@repo/tui";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: { canSubmit: true },
  render: ({ canSubmit }) =>
    Hint({
      move: new KeyBinding({
        keys: ["up", "down"],
        label: "↑/↓",
        action: "move",
      }),
      submit: new KeyBinding({
        keys: ["enter"],
        label: "enter",
        action: "select",
        enabled: canSubmit,
      }),
    }),
});

export const Default = meta.story({});

/** Hide the submit hint while the current choice is unavailable. */
export const WithoutSubmit = meta.story({ args: { canSubmit: false } });

import { definePreview } from "@effect-boxes/storybook/preview";
import addonA11y from "@storybook/addon-a11y";

export default definePreview({
  addons: [addonA11y()],
  parameters: {
    a11y: { test: "error" },
    terminal: {
      instructions: "Focus the terminal and use the keys shown in the prompt.",
    },
    // The terminal renderer passes the Storybook runtime context through React props.
    docs: { source: { type: "code" } },
  },
});

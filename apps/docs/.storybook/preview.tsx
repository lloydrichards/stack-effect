import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import addonVitest from "@storybook/addon-vitest";
import { definePreview } from "@storybook/react-vite";
import { ThemeStorageKey } from "~/components/atoms/theme-toggle";
import "./preview.css";

export default definePreview({
  addons: [addonDocs(), addonA11y(), addonVitest()],
  parameters: {
    controls: {
      disableSaveFromUI: true,
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: { codePanel: true },
    // Fail story tests on a11y violations, in Storybook and in `bun run test`.
    a11y: { test: "error" },
  },
  globalTypes: {
    theme: {
      description: "Color theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: ["light", "dark"],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [
    (Story, { globals }) => {
      // app.css keys dark tokens off a `.dark` ancestor, like the docs ThemeToggle.
      document.documentElement.classList.toggle(
        "dark",
        globals["theme"] === "dark",
      );

      return (
        <ThemeStorageKey value="storybook.theme">
          <Story />
        </ThemeStorageKey>
      );
    },
  ],
  tags: ["autodocs", "!manifest"],
});

import type { Preview } from "@storybook/react-vite";
import "../app/app.css";

const preview: Preview = {
  parameters: {
    options: {
      storySort: {
        method: "alphabetical",
        order: ["design", "atoms", "molecules", "organisms", "layouts", "*"],
      },
    },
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

      return <Story />;
    },
  ],
  tags: ["autodocs", "!manifest"],
};

export default preview;

import type { Preview } from "@storybook/react-vite";
import "../app/app.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: { test: "todo" },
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
  tags: ["autodocs"],
};

export default preview;

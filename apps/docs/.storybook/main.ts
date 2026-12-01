import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../stories/**/*.stories.@(ts|tsx)"],
  addons: [
    "@storybook/addon-docs",
    "@storybook/addon-a11y",
    "@storybook/addon-mcp",
    "@storybook/addon-vitest",
  ],
  framework: {
    name: "@storybook/react-vite",
    // The app's vite.config.ts runs React Router and MDX plugins that cannot render isolated stories.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
};

export default config;

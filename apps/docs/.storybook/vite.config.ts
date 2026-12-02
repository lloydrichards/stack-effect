import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  optimizeDeps: {
    include: [
      "@base-ui/react/accordion",
      "@base-ui/react/popover",
      "@effect/atom-react",
      "@effect/platform-browser/BrowserWorker",
      "@tanstack/store",
      "effect/reactivity",
      "react-dom",
      "shiki/themes/github-light-high-contrast.mjs",
      "storybook/viewport",
    ],
  },
  resolve: {
    tsconfigPaths: true,
  },
});

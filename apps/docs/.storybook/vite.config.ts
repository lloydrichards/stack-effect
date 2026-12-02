import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  optimizeDeps: {
    include: ["@base-ui/react/popover", "react-dom", "storybook/viewport"],
  },
  resolve: {
    tsconfigPaths: true,
  },
});

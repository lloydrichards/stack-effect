import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  optimizeDeps: { include: ["react-dom", "storybook/viewport"] },
  resolve: {
    tsconfigPaths: true,
  },
});

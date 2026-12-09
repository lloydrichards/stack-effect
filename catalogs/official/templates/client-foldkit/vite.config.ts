import { foldkit } from "@foldkit/vite-plugin";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type PluginOption } from "vite";

// NOTE: Modules append their Vite plugins here.
const plugins = Array.of<PluginOption>(foldkit(), tailwindcss());

export default defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 3000,
    strictPort: true,
    host: "127.0.0.1",
  },
});

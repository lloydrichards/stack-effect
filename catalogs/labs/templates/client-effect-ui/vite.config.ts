// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI Vite plugin.
import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [plugin({ entry: "/src/server.ts" })],
  resolve: { dedupe: ["effect"] },
});

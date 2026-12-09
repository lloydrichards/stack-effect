import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [plugin({ entry: "/src/server.ts" })],
  resolve: { dedupe: ["effect"] },
});

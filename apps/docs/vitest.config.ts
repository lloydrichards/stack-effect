import { fileURLToPath } from "node:url";
import mdx from "@mdx-js/rollup";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { Config, Effect } from "effect";
import { defineConfig } from "vitest/config";
import { docsMarkdown } from "./scripts/docs-markdown-plugin.ts";
import { remarkExamples } from "./scripts/remark-examples.ts";
import { registryFixtureServer } from "./test/fixtures/registry-fixture-server.ts";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  optimizeDeps: {
    include: [
      "@base-ui/react/accordion",
      "@base-ui/react/dialog",
      "@base-ui/react/field",
      "@base-ui/react/popover",
      "@base-ui/react/radio",
      "@base-ui/react/radio-group",
      "@effect/platform-browser/BrowserCrypto",
      "@effect/platform-browser/BrowserWorkerRunner",
      "@effect-vfs/memory",
      "@mdx-js/react",
      "@repo/scaffold/Apply",
      "@repo/scaffold/Catalog",
      "@storybook/addon-a11y",
      "@storybook/addon-docs",
      "@storybook/addon-vitest",
      "@storybook/react-vite",
      "d3-force",
      "fancy-ansi/react",
      "mdx-mermaid/lib/Mermaid",
      "shiki/langs/dockerfile.mjs",
      "shiki/langs/dotenv.mjs",
      "shiki/langs/javascript.mjs",
      "shiki/themes/github-light-high-contrast.mjs",
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["test/**/*.unit.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        // Only the browser project fetches the registry fixture.
        plugins: [
          mdx({
            providerImportSource: "@mdx-js/react",
            remarkPlugins: [remarkExamples],
          }),
          tailwindcss(),
          registryFixtureServer(),
          docsMarkdown(),
        ],
        test: {
          name: "browser",
          // The registry fixture has one shared outage/revision mode.
          fileParallelism: false,
          include: ["test/**/*.browser.test.{ts,tsx}"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // Renders every story, runs its play function, and checks a11y.
        // storybookTest ignores the builder's viteConfigPath, so extend it here for Tailwind.
        extends: "./.storybook/vite.config.ts",
        plugins: [
          storybookTest({
            configDir: Effect.runSync(
              Config.String("STORYBOOK_CONFIG_DIR").pipe(
                Config.withDefault(
                  fileURLToPath(new URL(".storybook", import.meta.url)),
                ),
              ),
            ),
            disableAddonDocs: false,
          }),
        ],
        test: {
          name: "storybook",
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});

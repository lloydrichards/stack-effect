import { defineMain } from "@effect-boxes/storybook/node";
import { Config, Effect, Option } from "effect";
import { mergeConfig } from "vite";

const PreviewConfig = Config.all({
  url: Config.option(Config.URL("LAB_PREVIEW_URL")),
});

const previewUrl = Option.getOrUndefined(Effect.runSync(PreviewConfig).url);

export default defineMain({
  framework: "@effect-boxes/storybook",
  stories: ["../stories/**/*.stories.ts"],
  addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
  core: { allowedHosts: previewUrl ? [previewUrl.hostname] : [] },
  features: { docgenServer: false },
  typescript: { reactDocgen: false },
  viteFinal: (config) =>
    previewUrl
      ? mergeConfig(config, {
          server: { ws: { clientPort: Number(previewUrl.port || 443) } },
        })
      : config,
});

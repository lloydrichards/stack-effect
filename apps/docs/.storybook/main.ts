// The Storybook manifest hook reads story source in its Node process.
// @effect-diagnostics nodeBuiltinImport:off
import { readFile } from "node:fs/promises";
import type { StorybookConfig } from "@storybook/react-vite";
import { babelParse, babelPrint, types } from "storybook/internal/babel";
import type { Manifests } from "storybook/internal/types";
import { rehypeCode } from "../scripts/rehype-code.ts";

const config: StorybookConfig & {
  experimental_manifests: (
    manifests: Manifests | undefined,
  ) => Promise<Manifests | undefined>;
} = {
  stories: ["../stories/**/*.stories.@(ts|tsx)"],
  addons: [
    {
      name: "@storybook/addon-docs",
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: { rehypePlugins: [rehypeCode] },
        },
      },
    },
    "@storybook/addon-a11y",
    {
      name: "@storybook/addon-mcp",
      // Dev search and test results include stories outside the reviewed manifest.
      options: { toolsets: { dev: false, test: false } },
    },
    "@storybook/addon-vitest",
  ],
  framework: {
    name: "@storybook/react-vite",
    // The app's vite.config.ts runs React Router and MDX plugins that cannot render isolated stories.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  experimental_manifests: async (manifests) => {
    const components = Object.values(manifests?.components?.components ?? {});
    await Promise.all(
      components
        .filter(
          ({ path }) =>
            path.startsWith("./stories/components/atoms/") ||
            path ===
              "./stories/components/molecules/select-field.stories.tsx" ||
            path === "./stories/components/molecules/text-field.stories.tsx" ||
            path ===
              "./stories/components/organisms/repository-workspace.stories.tsx" ||
            path ===
              "./stories/components/recipe-builder/target-selector/target-options.stories.tsx",
        )
        .map(async (component) => {
          const source = await readFile(component.path, "utf8");

          const imports = babelParse(source).program.body.filter(
            types.isImportDeclaration,
          );

          // Stories use workspace aliases and may reference hooks or helpers outside JSX.
          component.stories = component.stories.map((story) => {
            if (!story.snippet) return story;

            const names = new Set<string>();
            types.traverseFast(babelParse(story.snippet), (node) => {
              if (types.isIdentifier(node) || types.isJSXIdentifier(node)) {
                names.add(node.name);
              }
            });

            const statements = imports.flatMap((declaration) => {
              const specifiers = declaration.specifiers.filter(({ local }) =>
                names.has(local.name),
              );

              const statement = { ...declaration, specifiers };

              return specifiers.length > 0 ? [babelPrint(statement)] : [];
            });

            return {
              ...story,
              snippet: [...statements, "", story.snippet].join("\n"),
            };
          });
          delete component.import;
        }),
    );

    return manifests;
  },
};

export default config;

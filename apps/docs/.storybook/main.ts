// The Storybook manifest hook reads story source in its Node process.
// @effect-diagnostics nodeBuiltinImport:off
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "@babel/generator";
import { parse } from "@babel/parser";
import * as types from "@babel/types";
import type { StorybookConfig } from "@storybook/react-vite";
import type { Manifests } from "storybook/internal/types";
import { rehypeCode } from "../scripts/rehype-code.ts";
import { indexSharedStories } from "./story-policy.ts";

const packageDirectory = (name: string) =>
  dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)));

const config: StorybookConfig & {
  experimental_manifests: (
    manifests: Manifests | undefined,
  ) => Promise<Manifests | undefined>;
} = {
  stories: ["../stories/**/*.stories.@(ts|tsx)"],
  experimental_indexers: indexSharedStories,
  addons: [
    {
      name: packageDirectory("@storybook/addon-docs"),
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: { rehypePlugins: [rehypeCode] },
        },
      },
    },
    packageDirectory("@storybook/addon-a11y"),
    {
      name: packageDirectory("@storybook/addon-mcp"),
      // Dev search and test results include stories outside the reviewed manifest.
      options: { toolsets: { dev: false, test: false } },
    },
    packageDirectory("@storybook/addon-vitest"),
  ],
  framework: {
    name: packageDirectory("@storybook/react-vite"),
    // The app's vite.config.ts runs React Router and MDX plugins that cannot render isolated stories.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  experimental_manifests: async (manifests) => {
    const components = Object.values(manifests?.components?.components ?? {});
    await Promise.all(
      components
        .filter(({ path }) => path.startsWith("./stories/components/"))
        .map(async (component) => {
          const source = await readFile(component.path, "utf8");

          const ast = parse(source, {
            sourceType: "module",
            plugins: ["typescript", "jsx"],
          });

          const imports = ast.program.body.filter(types.isImportDeclaration);

          // Stories use workspace aliases and may reference hooks or helpers outside JSX.
          component.stories = component.stories.map((story) => {
            if (!story.snippet) return story;

            const names = new Set<string>();

            const snippet = parse(story.snippet, {
              sourceType: "module",
              plugins: ["typescript", "jsx"],
            });

            types.traverseFast(snippet, (node) => {
              if (types.isIdentifier(node) || types.isJSXIdentifier(node)) {
                names.add(node.name);
              }
            });

            const statements = imports.flatMap((declaration) => {
              const specifiers = declaration.specifiers.filter(({ local }) =>
                names.has(local.name),
              );

              const statement = { ...declaration, specifiers };

              return specifiers.length > 0 ? [generate(statement).code] : [];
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
  storySorts: [
    {
      method: "alphabetical",
      order: ["design", "atoms", "molecules", "organisms", "layouts", "*"],
    },
  ],
};

export default config;

// The Storybook manifest hook reads story source in its Node process.
import { readFile } from "node:fs/promises";
import { generate } from "@babel/generator";
import { parse } from "@babel/parser";
import * as types from "@babel/types";
import type { StorybookConfig } from "@storybook/react-vite";
import type { Manifests } from "storybook/internal/types";
import { rehypeCode } from "../scripts/rehype-code.ts";
import { remarkExamples } from "../scripts/remark-examples.ts";
import {
  factoryDescription,
  indexSharedStories,
  withFactoryDocs,
} from "./story-policy.ts";

const config: StorybookConfig & {
  experimental_enrichCsf: typeof withFactoryDocs;
  experimental_manifests: (
    manifests: Manifests | undefined,
  ) => Promise<Manifests | undefined>;
} = {
  stories: ["../stories/**/*.stories.@(ts|tsx)"],
  experimental_indexers: indexSharedStories,
  experimental_enrichCsf: withFactoryDocs,
  features: { componentsManifest: true },
  addons: [
    {
      name: "@storybook/addon-docs",
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: {
            remarkPlugins: [remarkExamples],
            rehypePlugins: [rehypeCode],
          },
        },
      },
    },
    "@storybook/addon-a11y",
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
        .filter(({ path }) => path.startsWith("./stories/components/"))
        .map(async (component) => {
          const source = await readFile(component.path, "utf8");
          const description = factoryDescription(source, component.path);

          if (description) component.description = description;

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

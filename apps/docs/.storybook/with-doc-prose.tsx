import { MDXProvider } from "@mdx-js/react";
import type { Decorator } from "@storybook/react-vite";
import { proseComponents } from "~/components/prose-components";

export const withDocProse: Decorator = (Story) => (
  <div className="mx-auto max-w-[72ch] px-1 py-5 text-foreground">
    <div className="@container">
      <MDXProvider components={proseComponents}>
        <Story />
      </MDXProvider>
    </div>
  </div>
);

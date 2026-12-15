import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect } from "storybook/test";
import { DocFooter } from "~/components/organisms/doc-footer";

const meta = {
  title: "organisms/DocFooter",
  id: "components-organisms-doc-footer",
  component: DocFooter,
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={["/reference/cli"]}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof DocFooter>;

export default meta;

type Story = StoryObj<typeof meta>;

export const CliOverview: Story = {
  name: "CLI overview",
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "View this page on GitHub" }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/reference\/cli\/index\.mdx$/),
    );
  },
};

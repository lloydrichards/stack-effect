import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { expect } from "storybook/test";
import { DocFooter } from "~/components/organisms/doc-footer";

/** The current route determines the adjacent guides and the source file linked on GitHub. */
const meta = {
  title: "organisms/DocFooter",
  id: "components-organisms-doc-footer",
  component: DocFooter,
} satisfies Meta<typeof DocFooter>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Link to the generated index file for a CLI reference section. */
export const CliOverview: Story = {
  name: "CLI overview",
  render: () => (
    <MemoryRouter initialEntries={["/reference/cli"]}>
      <DocFooter />
    </MemoryRouter>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "View this page on GitHub" }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/reference\/cli\/index\.mdx$/),
    );
  },
};

/** The project tutorial links back to its overview and forward to the next guide. */
export const Guide: Story = {
  render: () => (
    <MemoryRouter initialEntries={["/getting-started"]}>
      <DocFooter />
    </MemoryRouter>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("link", { name: "Overview" }));
    await expect(
      canvas.getByRole("link", { name: "View this page on GitHub" }),
    ).toHaveAttribute("href", expect.stringMatching(/\/docs\.mdx$/));
    await userEvent.click(
      canvas.getByRole("link", { name: "Build your first project" }),
    );
    await expect(
      canvas.getByRole("link", { name: "View this page on GitHub" }),
    ).toHaveAttribute("href", expect.stringMatching(/\/getting-started\.mdx$/));
  },
};

/** The landing page gives readers project links instead of a reading order. */
export const Landing: Story = {
  render: () => (
    <MemoryRouter initialEntries={["/"]}>
      <DocFooter />
    </MemoryRouter>
  ),
};

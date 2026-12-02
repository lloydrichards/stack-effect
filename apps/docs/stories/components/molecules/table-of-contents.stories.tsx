import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { TableOfContents } from "~/components/molecules/table-of-contents";

/**
 * Page navigation built from the MDX headings. Below `xl` it renders as a
 * collapsible above the content; `desktopOnly` renders the fixed right rail.
 */
const meta = {
  title: "molecules/TableOfContents",
  component: TableOfContents,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    toc: [
      { id: "install", value: "Install", depth: 2 },
      { id: "create-a-project", value: "Create a project", depth: 2 },
      { id: "choose-targets", value: "Choose targets", depth: 3 },
      { id: "add-modules", value: "Add modules", depth: 3 },
      { id: "next-steps", value: "Next steps", depth: 2 },
    ],
  },
} satisfies Meta<typeof TableOfContents>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Mobile: Story = {};

export const ShouldCloseOnNavigation: Story = {
  name: "closes after selecting a heading",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const navigation = within(
      canvas.getByRole("navigation", { name: "On this page" }),
    );
    const trigger = navigation.getByRole("button", { name: "On this page" });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(navigation.getByRole("link", { name: "Install" }));
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
};

/** Visible only at the `xl` breakpoint and wider. */
export const DesktopRail: Story = {
  args: { desktopOnly: true },
  parameters: { layout: "fullscreen" },
};

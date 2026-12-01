import type { Meta, StoryObj } from "@storybook/react-vite";
import { ThemeToggle } from "~/components/theme-toggle";

/**
 * Switches the `.dark` class on the document root and remembers the choice in
 * localStorage. In Storybook it overrides the toolbar theme until you change
 * the toolbar again.
 */
const meta = {
  title: "components/ThemeToggle",
  component: ThemeToggle,
  tags: ["autodocs"],
} satisfies Meta<typeof ThemeToggle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

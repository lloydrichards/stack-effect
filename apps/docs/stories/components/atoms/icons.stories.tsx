import type { Meta, StoryObj } from "@storybook/react-vite";
import { GithubIcon } from "~/components/atoms/icons";

/**
 * Brand icons that lucide does not ship. They inherit `currentColor` and
 * accept SVG props.
 */
const meta = {
  id: "ui-icons",
  title: "atoms/Icons",
  component: GithubIcon,
  tags: ["autodocs"],
  args: { className: "size-6" },
} satisfies Meta<typeof GithubIcon>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Github: Story = { name: "GitHub" };

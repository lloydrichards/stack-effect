import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ExampleLink } from "~/components/organisms/example-link";

/** Open a recipe in a new tab so the reader can return to the guide. */
const meta = {
  title: "organisms/ExampleLink",
  component: ExampleLink,
  parameters: { layout: "centered" },
  args: {
    destination: "Builder",
    href: "/builder?name=demo-ask&target=cli%2Fapp%3Acli-command-chat-ask&no-git=",
  },
} satisfies Meta<typeof ExampleLink>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Let the reader edit a command's recipe in Builder. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const link = canvas.getByRole("link", {
      name: `Open in ${args.destination}`,
    });

    await userEvent.tab();
    await expect(link).toHaveFocus();
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute(
      "href",
      expect.stringContaining(args.href),
    );
  },
};

/** Show the dependencies behind a selected CLI command in Explorer. */
export const Explorer: Story = {
  args: {
    destination: "Explorer",
    href: "/explorer?name=demo-ask&target=cli%2Fapp%3Acli-command-chat-ask&no-git=",
  },
};

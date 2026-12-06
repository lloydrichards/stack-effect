import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";
import { InfoPopover } from "~/components/molecules/info-popover";

const meta = {
  title: "molecules/InfoPopover",
  component: InfoPopover,
  parameters: { layout: "centered" },
  args: {
    title: "HTTP API Client",
    description: "Call a typed HTTP API from a React client.",
  },
} satisfies Meta<typeof InfoPopover>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: "Details for HTTP API Client",
    });

    await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        screen.getByRole("dialog", { name: "HTTP API Client" }),
      ).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const LongTitle: Story = {
  name: "Wrap a long catalog name",
  args: {
    title: "w".repeat(32),
    description: "Registry JSON URL",
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: `Details for ${args.title}` }),
    );

    const title = await screen.findByRole("heading", { name: args.title });
    await waitFor(() => expect(title).toBeVisible());
    await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
  },
};

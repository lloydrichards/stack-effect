import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { TextField } from "~/components/molecules/text-field";

const hint = "Leave blank for the default folder. Use / to nest folders.";

const meta = {
  title: "molecules/TextField",
  component: TextField,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: (Story) => (
    <div className="max-w-sm">
      <Story />
    </div>
  ),
  args: {
    label: "Target name (optional)",
    hint,
    placeholder: "e.g. team/api",
  },
} satisfies Meta<typeof TextField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
  play: async ({ canvas, args }) => {
    const input = canvas.getByRole("textbox", { name: args.label });

    await expect(input).toHaveAccessibleDescription(hint);
    await expect(input).toBeValid();
  },
};

export const WithError: Story = {
  tags: ["manifest"],
  parameters: { controls: { disableSaveFromUI: true } },
  args: {
    defaultValue: "server-api",
    errors: [
      { message: "This name conflicts with the target at apps/server-api." },
    ],
  },
  play: async ({ canvas, args }) => {
    const input = canvas.getByRole("textbox", { name: args.label });
    const alert = canvas.getByRole("alert");

    await expect(input).toBeInvalid();
    await expect(alert).toBeVisible();
    await expect(input).toHaveAccessibleDescription(
      `${hint} ${alert.textContent}`,
    );
  },
};

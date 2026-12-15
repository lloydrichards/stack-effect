import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { TextField } from "~/components/molecules/text-field";

/** Pair a text input with a visible label, optional hint and validation errors. */
const meta = {
  title: "molecules/TextField",
  component: TextField,
  parameters: {
    layout: "padded",
    controls: {
      include: [
        "label",
        "placeholder",
        "hint",
        "errors",
        "density",
        "disabled",
        "type",
      ],
    },
  },
  decorators: (Story) => (
    <div className="max-w-sm">
      <Story />
    </div>
  ),
  args: {
    label: "Target name (optional)",
    hint: "Leave blank for the default folder. Use / to nest folders.",
    placeholder: "e.g. team/api",
  },
} satisfies Meta<typeof TextField>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Use the hint to explain how the target name changes the folder path. */
export const Default: Story = {
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: args.label });

    await expect(input).toHaveAccessibleDescription(args.hint);
    await expect(input).toBeValid();
    await userEvent.type(input, "team/api");
    await expect(input).toHaveValue("team/api");
    await userEvent.clear(input);
  },
};

/** A validation error adds to the hint so both are available to screen readers. */
export const WithError: Story = {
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
      [args.hint, alert.textContent].filter(Boolean).join(" "),
    );
  },
};

/** Disable editing when the target name comes from an existing project. */
export const Disabled: Story = {
  args: {
    disabled: true,
    defaultValue: "server-api",
    hint: "This target already exists.",
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("textbox", { name: args.label }),
    ).toBeDisabled();
  },
};

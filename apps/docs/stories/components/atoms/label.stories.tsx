import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId } from "react";
import { expect } from "storybook/test";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";

/** Connect a visible label to its input so clicking the text focuses the field. */
const meta = {
  title: "atoms/Label",
  component: Label,
  args: { children: "Target name" },
  parameters: { controls: { include: ["children"] } },
  render: function RenderLabel(args) {
    const id = useId();

    return (
      <div className="grid max-w-sm gap-2">
        <Label {...args} htmlFor={id} />
        <Input id={id} placeholder="api" />
      </div>
    );
  },
} satisfies Meta<typeof Label>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ShouldFocusInput: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText("Target name"));
    await expect(
      canvas.getByRole("textbox", { name: "Target name" }),
    ).toHaveFocus();
  },
};

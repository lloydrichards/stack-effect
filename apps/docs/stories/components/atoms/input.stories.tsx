import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";

/**
 * Use a visible label when the surrounding form does not already identify the field.
 */
const meta = {
  id: "ui-base-input",
  title: "atoms/Input",
  component: Input,
  tags: ["autodocs"],
  args: {
    type: "email",
    placeholder: "name@example.com",
    disabled: false,
  },
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-96">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Input>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Give the field an accessible name even when the placeholder changes.
 */
export const Default: Story = { args: { "aria-label": "Email" } };

/**
 * Disable the input while the form is unavailable.
 */
export const Disabled: Story = {
  args: { ...Default.args, disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeDisabled();
  },
};

/**
 * Keep the field name visible while the user types.
 */
export const WithLabel: Story = {
  render: (args) => (
    <div className="grid items-center gap-1.5">
      <Label htmlFor="email">Email</Label>
      <Input {...args} id="email" />
    </div>
  ),
};

/**
 * Use `aria-describedby` to associate helper text with the input.
 */
export const WithHelperText: Story = {
  render: (args) => (
    <div className="grid items-center gap-1.5">
      <Label htmlFor="email-2">Email</Label>
      <Input {...args} id="email-2" aria-describedby="email-2-help" />
      <p id="email-2-help" className="text-muted-foreground text-sm">
        Enter your email address.
      </p>
    </div>
  ),
};

/**
 * Pair a labelled input with a submit button inside a form.
 */
export const WithButton: Story = {
  render: (args) => (
    <form
      aria-label="Email subscription"
      className="grid gap-1.5"
      onSubmit={(event) => event.preventDefault()}
    >
      <Label htmlFor="subscribe-email">Email</Label>
      <div className="flex items-center gap-2">
        <Input {...args} id="subscribe-email" name="email" required />
        <Button type="submit">Subscribe</Button>
      </div>
    </form>
  ),
};

export const ShouldEnterText: Story = {
  ...Default,
  name: "Accept an email address",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, step, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Email" });
    const mockedInput = "developer@example.com";

    await step("focus and type into the input field", async () => {
      await userEvent.click(input);
      await userEvent.type(input, mockedInput);
    });

    await expect(input).toHaveValue(mockedInput);
  },
};

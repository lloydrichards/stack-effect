import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";

/**
 * Displays a form input field or a component that looks like an input field.
 */
const meta = {
  id: "ui-base-input",
  title: "atoms/Input",
  component: Input,
  tags: ["autodocs"],
  argTypes: {},
  args: {
    type: "email",
    placeholder: "Email",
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
 * The default form of the input field.
 */
export const Default: Story = {};

/**
 * Use the `disabled` prop to make the input non-interactive and appears faded,
 * indicating that input is not currently accepted.
 */
export const Disabled: Story = {
  args: { disabled: true },
};

/**
 * Use the `Label` component to includes a clear, descriptive label above or
 * alongside the input area to guide users.
 */
export const WithLabel: Story = {
  render: (args) => (
    <div className="grid items-center gap-1.5">
      <Label htmlFor="email">{args.placeholder}</Label>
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
      <Label htmlFor="email-2">{args.placeholder}</Label>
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
  name: "when user enters text, should see it in the input field",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, step }) => {
    const input = await canvas.findByPlaceholderText(/email/i);
    const mockedInput = "mocked@shadcn.com";

    await step("focus and type into the input field", async () => {
      await userEvent.click(input);
      await userEvent.type(input, mockedInput);
    });

    await expect(input).toHaveValue(mockedInput);
  },
};

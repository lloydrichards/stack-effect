import type { Meta, StoryObj } from "@storybook/react-vite";
import { Fragment } from "react";
import { expect, fn, waitFor, within } from "storybook/test";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "~/components/atoms/select";

/**
 * Displays a list of options for the user to pick from—triggered by a button.
 */
const meta: Meta<typeof Select> = {
  id: "ui-base-select",
  title: "atoms/Select",
  component: Select,
  tags: ["autodocs"],
  argTypes: {},
  args: {
    onValueChange: fn(),
  },
  render: (args) => {
    const foodGroups = [
      {
        label: "Fruits",
        items: [
          { value: "apple", label: "Apple" },
          { value: "banana", label: "Banana" },
          { value: "blueberry", label: "Blueberry" },
          { value: "grapes", label: "Grapes" },
          { value: "pineapple", label: "Pineapple" },
        ],
      },
      {
        label: "Vegetables",
        items: [
          { value: "aubergine", label: "Aubergine" },
          { value: "broccoli", label: "Broccoli" },
          { value: "carrot", label: "Carrot", disabled: true },
          { value: "courgette", label: "Courgette" },
          { value: "leek", label: "Leek" },
        ],
      },
      {
        label: "Meat",
        items: [
          { value: "beef", label: "Beef" },
          { value: "chicken", label: "Chicken" },
          { value: "lamb", label: "Lamb" },
          { value: "pork", label: "Pork" },
        ],
      },
    ];

    return (
      <Select {...args} items={foodGroups}>
        <SelectTrigger aria-label="Food" className="w-full">
          <SelectValue placeholder="Choose a food" />
        </SelectTrigger>
        <SelectContent listLabel="Food">
          {foodGroups.map(({ label, items }, index) => (
            <Fragment key={label}>
              {index > 0 && <SelectSeparator />}
              <SelectGroup>
                <SelectLabel>{label}</SelectLabel>
                {items.map(({ value, label, disabled }) => (
                  <SelectItem key={value} value={value} disabled={disabled}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </Fragment>
          ))}
        </SelectContent>
      </Select>
    );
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
} satisfies Meta<typeof Select>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Group related options and mark individual choices as unavailable with `disabled`.
 */
export const Default: Story = {};

export const ShouldSelectOption: Story = {
  name: "when an option is selected, should be checked",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement, step, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const select = canvas.getByRole("combobox", { name: "Food" });

    await step("open and select item", async () => {
      await userEvent.click(select);

      const options = within(
        await body.findByRole("listbox", { name: "Food" }),
      );

      await userEvent.click(options.getByRole("option", { name: "Banana" }));
      await expect(args.onValueChange).toHaveBeenCalledWith(
        "banana",
        expect.anything(),
      );
      await waitFor(() => expect(select).toHaveTextContent(/^Banana$/u));
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument(),
      );
    });

    await step("verify the selected option", async () => {
      await userEvent.click(select);

      const options = within(
        await body.findByRole("listbox", { name: "Food" }),
      );

      await expect(
        options.getByRole("option", { name: "Banana" }),
      ).toHaveAttribute("aria-selected", "true");
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(select).toHaveFocus());
    });
  },
};

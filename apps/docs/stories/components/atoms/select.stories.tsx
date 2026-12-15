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
 * Choose a target from a grouped list.
 */
const meta = {
  id: "ui-base-select",
  title: "atoms/Select",
  component: Select,
  tags: ["autodocs"],
  args: {
    onValueChange: fn(),
  },
  render: (args) => {
    const targetGroups = [
      {
        label: "Applications",
        items: [
          { value: "client-react", label: "React client" },
          { value: "server", label: "HTTP server" },
        ],
      },
      {
        label: "Packages",
        items: [
          { value: "library", label: "Library" },
          { value: "database", label: "Database", disabled: true },
        ],
      },
    ];

    return (
      <Select {...args} items={targetGroups}>
        <SelectTrigger aria-label="Target" className="w-full">
          <SelectValue placeholder="Choose a target" />
        </SelectTrigger>
        <SelectContent listLabel="Target">
          {targetGroups.map(({ label, items }, index) => (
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
    const select = canvas.getByRole("combobox", { name: "Target" });

    await step("open and select item", async () => {
      await userEvent.click(select);

      const options = within(
        await body.findByRole("listbox", { name: "Target" }),
      );

      await userEvent.click(
        options.getByRole("option", { name: "HTTP server" }),
      );
      await expect(args.onValueChange).toHaveBeenCalledWith(
        "server",
        expect.anything(),
      );
      await waitFor(() => expect(select).toHaveTextContent(/^HTTP server$/u));
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument(),
      );
    });

    await step("verify the selected option", async () => {
      await userEvent.click(select);

      const options = within(
        await body.findByRole("listbox", { name: "Target" }),
      );

      await expect(
        options.getByRole("option", { name: "HTTP server" }),
      ).toHaveAttribute("aria-selected", "true");
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(body.queryByRole("listbox")).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(select).toHaveFocus());
    });
  },
};

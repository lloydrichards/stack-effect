import { useState } from "react";
import { expect, fn } from "storybook/test";
import { ProviderChoices } from "~/components/recipe-builder/provider-choices";
import preview from "../../../.storybook/preview";

const meta = preview.meta({
  title: "recipe-builder/ProviderChoices",
  component: ProviderChoices,
  tags: ["!autodocs"],
  args: {
    label: "Database",
    description: "Choose a provider to configure this target’s modules.",
    choices: [
      { value: "sqlite", label: "SQLite" },
      { value: "postgres", label: "Postgres" },
    ],
    value: "sqlite",
    onSelect: fn(),
  },
  argTypes: {
    value: {
      name: "Initial provider",
      control: "radio",
      options: ["sqlite", "postgres"],
    },
    choices: { control: false },
  },
  decorators: (Story, { args }) => <Story key={args.value} />,
  render: function RenderProviderChoices(args) {
    const [value, setValue] = useState(args.value);

    return (
      <ProviderChoices
        {...args}
        value={value}
        onSelect={(next) => {
          setValue(next);
          args.onSelect(next);
        }}
      />
    );
  },
});

export const Default = meta.story({});

/** Keep a blocked choice visible so the reader can see what prevents selection. */
export const Unavailable = meta.story({
  args: {
    choices: [
      { value: "sqlite", label: "SQLite" },
      {
        value: "postgres",
        label: "Postgres",
        disabled: true,
        reason: "Conflicts with SQLite.",
      },
    ],
  },
  argTypes: { value: { control: false } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("radio", { name: "Postgres" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(canvas.getByText("Conflicts with SQLite.")).toBeVisible();
  },
});

export const ShouldChooseWithArrowKeys = meta.story({
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole("radio", { name: "SQLite" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("radio", { name: "Postgres" })).toBeChecked();
    await expect(args.onSelect).toHaveBeenCalledWith("postgres");
  },
});

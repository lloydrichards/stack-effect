import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  RadioGroup,
  RadioGroupChoice,
  RadioGroupChoiceDescription,
  RadioGroupChoiceLabel,
} from "~/components/atoms/radio-group";
import renderSources from "./radio-group.stories.tsx?story-renders";

/** Use one choice per row when the selected option needs an explanation. Use a compact layout for short labels. */
const meta = {
  id: "ui-base-radiogroup",
  title: "atoms/RadioGroup",
  component: RadioGroup,
  tags: ["autodocs"],
} satisfies Meta<typeof RadioGroup<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Make each row clickable and show details when it is selected. */
export const Default: Story = {
  parameters: { docs: { source: { code: renderSources["RenderDefault"] } } },
  render: function RenderDefault(args) {
    return (
      <RadioGroup aria-label="Delivery method" layout="list" {...args}>
        <RadioGroupChoice value="standard">
          <RadioGroupChoiceLabel>Standard</RadioGroupChoiceLabel>
          <RadioGroupChoiceDescription>
            Arrives in three to five days.
          </RadioGroupChoiceDescription>
        </RadioGroupChoice>
        <RadioGroupChoice value="express">
          <RadioGroupChoiceLabel>Express</RadioGroupChoiceLabel>
          <RadioGroupChoiceDescription>
            Arrives the next business day.
          </RadioGroupChoiceDescription>
        </RadioGroupChoice>
      </RadioGroup>
    );
  },
};

/** Place short choices next to each other and wrap them when space runs out. */
export const Inline: Story = {
  args: { defaultValue: "standard" },
  parameters: { docs: { source: { code: renderSources["RenderInline"] } } },
  render: function RenderInline(args) {
    return (
      <RadioGroup aria-label="Delivery method" layout="inline" {...args}>
        <RadioGroupChoice value="standard">
          <RadioGroupChoiceLabel>Standard</RadioGroupChoiceLabel>
        </RadioGroupChoice>
        <RadioGroupChoice value="express">
          <RadioGroupChoiceLabel>Express</RadioGroupChoiceLabel>
        </RadioGroupChoice>
      </RadioGroup>
    );
  },
};

export const ShouldToggleRadio: Story = {
  ...Default,
  name: "Select one option at a time",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const standard = canvas.getByRole("radio", { name: "Standard" });
    const express = canvas.getByRole("radio", { name: "Express" });
    const standardDetails = canvas.getByText("Arrives in three to five days.");
    const expressDetails = canvas.getByText("Arrives the next business day.");
    await expect(standardDetails).not.toBeVisible();
    await expect(expressDetails).not.toBeVisible();
    await expect(standard).not.toHaveAccessibleDescription();
    await expect(express).not.toHaveAccessibleDescription();
    await userEvent.click(canvas.getByText("Express"));
    await expect(express).toBeChecked();
    await expect(standard).not.toBeChecked();
    await expect(expressDetails).toBeVisible();
    await expect(express).toHaveAccessibleDescription(
      "Arrives the next business day.",
    );
    await userEvent.keyboard("{ArrowUp}");
    await expect(standard).toBeChecked();
    await expect(standard).toHaveFocus();
    await expect(express).not.toBeChecked();
    await expect(expressDetails).not.toBeVisible();
    await expect(standardDetails).toBeVisible();
    await expect(express).not.toHaveAccessibleDescription();
    await expect(standard).toHaveAccessibleDescription(
      "Arrives in three to five days.",
    );
  },
};

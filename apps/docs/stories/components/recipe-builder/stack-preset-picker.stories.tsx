import { expect } from "storybook/test";
import { StackPresetPicker } from "~/components/recipe-builder/stack-preset-picker";
import preview from "../../../.storybook/preview";
import { BuilderStoryState } from "../../../test/components/recipe-builder/builder-story-fixture";

const meta = preview.meta({
  title: "recipe-builder/StackPresetPicker",
  component: StackPresetPicker,
  tags: ["!autodocs"],
  parameters: { layout: "padded", controls: { disableSaveFromUI: false } },
  decorators: (Story) => (
    <BuilderStoryState>
      <Story />
    </BuilderStoryState>
  ),
});

export const Default = meta.story({});

/** Show the selected preset before the user makes further changes to the recipe. */
export const WithPreset = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "CAFE Starter" }));
    await expect(
      canvas.getByRole("radio", { name: "CAFE Starter" }),
    ).toBeChecked();
    await expect(canvas.getByRole("radio", { name: "None" })).not.toBeChecked();
  },
});

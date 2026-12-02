import { Accordion } from "@base-ui/react/accordion";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { ActiveTargetConfiguration } from "~/components/recipe-builder/target-selector/target-configuration";
import { TargetPanel } from "~/components/recipe-builder/target-selector/target-panel";
import { useTargetEditor } from "~/components/recipe-builder/target-selector/use-target-editor";
import { BuilderStoryState } from "../../../../test/components/recipe-builder/builder-story-fixture";

const meta = {
  title: "recipe-builder/TargetPanel",
  component: TargetPanel,
  tags: ["!autodocs"],
  parameters: { layout: "padded" },
  args: {
    id: "client-1",
    kind: "client-react",
    title: "React Client",
    displayName: "web",
    path: "apps/web",
  },
  decorators: (Story) => (
    <BuilderStoryState withTarget>
      <Story />
    </BuilderStoryState>
  ),
  render: function Render(args) {
    const editor = useTargetEditor();
    const expanded = editor.activeTarget?.id === args.id;
    return (
      <Accordion.Root<string>
        render={<ul aria-label="Selected targets" />}
        className="divide-y border-y"
        value={expanded ? [args.id] : []}
        onValueChange={([id]) => editor.selectTarget(id)}
      >
        <TargetPanel {...args}>
          {expanded && <ActiveTargetConfiguration editor={editor} />}
        </TargetPanel>
      </Accordion.Root>
    );
  },
} satisfies Meta<typeof TargetPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Open one target to see its modules and settings together. */
export const InlineConfiguration: Story = {
  name: "Configure a target inline",
  play: async ({ canvas }) => {
    const target = canvas.getByRole("button", {
      name: "Configure modules for web, client-react",
    });
    await userEvent.click(target);
    await expect(target).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText("Target settings")).toBeVisible();
    await expect(
      canvas.getByText("HTTP API Client", { exact: true }),
    ).toBeVisible();
  },
};

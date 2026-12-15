import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { CopyButton } from "~/components/atoms/copy-button";

/**
 * Icon button that copies a value to the clipboard. It positions itself in the
 * top-right corner of its nearest relative parent.
 */
const meta = {
  id: "ui-copybutton",
  title: "atoms/CopyButton",
  component: CopyButton,
  tags: ["autodocs"],
  args: { getValue: () => "bun install", reveal: "hover" },
  parameters: { controls: { include: ["reveal"] } },
  render: (args) => {
    const command = args.getValue();

    return (
      <div className="group relative w-full max-w-80 rounded-sm border border-code-block-border bg-code-block p-4 pr-14">
        <code className="font-mono text-sm text-code-block-foreground">
          {command}
        </code>
        <CopyButton {...args} getValue={() => command} />
      </div>
    );
  },
} satisfies Meta<typeof CopyButton>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Add `group` to the relative parent to reveal CopyButton on hover or keyboard focus. It stays visible on small screens. */
export const Default: Story = { name: "Reveal on hover or focus" };

/** Use `reveal="always"` when the copy action should be visible at rest. */
export const AlwaysVisible: Story = { args: { reveal: "always" } };

export const ShouldCopyWithKeyboard: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const copy = canvas.getByRole("button", { name: "Copy code" });
    const user = userEvent.setup({ document: copy.ownerDocument });
    await user.tab();
    await expect(copy).toHaveFocus();
    await expect(copy).toBeVisible();
    await user.keyboard("{Enter}");
    await canvas.findByRole("button", { name: "Code copied" });
    await expect(
      copy.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe("bun install");
  },
};

import { expect, fn, userEvent } from "storybook/test";
import { CommandDock } from "~/components/organisms/command-dock";
import preview from "../../../.storybook/preview";

/** Copy the CLI command for a recipe or share its Builder link. */
const meta = preview.meta({
  // Preserve Storybook links after moving the dock to Organisms.
  id: "molecules-commanddock",
  title: "organisms/CommandDock",
  component: CommandDock,
  argTypes: {
    onCopySuccess: { control: false },
    onShareSuccess: { control: false },
  },
  parameters: { layout: "padded" },
  args: {
    command: "bunx stack-effect@latest init my-app --yes",
    summary: "New repository",
    // The docs page pins it to the viewport; stories render it in flow.
    sticky: false,
    onCopySuccess: fn(),
    onShareSuccess: fn(),
  },
});

/** Offer a copy action for a new repository. */
export const Default = meta.story({});

/** Share a recipe URL without copying the command. */
export const WithShare = meta.story({
  args: {
    shareUrl: "https://stack-effect.lloydrichards.dev/builder?name=my-app",
  },
});

/** Keep the command visible while the selection is incomplete. */
export const Disabled = meta.story({
  args: {
    disabled: true,
    summary: "Choose a target to build a command",
  },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Copy command" }),
    ).toBeDisabled();
    await expect(args.onCopySuccess).not.toHaveBeenCalled();
  },
});

/** Scroll the command independently so the copy action stays within reach. */
export const LongCommand = meta.story({
  args: {
    command:
      "bunx stack-effect@latest create slack-bot --runtime bun --catalog official --catalog labs=https://stack-effect.lloydrichards.dev/registry/v1/labs.json --target server/support:server-slack-bot --yes",
    summary: "1 target · 2 catalogs",
  },
});

export const ShouldCopyCommand = meta.story({
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });
    await user.click(canvas.getByRole("button", { name: "Copy command" }));
    await expect(
      await canvas.findByRole("button", { name: "Copied" }),
    ).toBeVisible();
    await expect(args.onCopySuccess).toHaveBeenCalledOnce();
    await expect(args.onShareSuccess).not.toHaveBeenCalled();
    await expect(navigator.clipboard.readText()).resolves.toBe(args.command);
  },
});

export const ShouldCopyShareLink = WithShare.extend({
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, canvasElement }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });
    await user.click(canvas.getByRole("button", { name: "Share recipe" }));
    await expect(
      await canvas.findByRole("button", { name: "Copied" }),
    ).toBeVisible();
    await expect(args.onShareSuccess).toHaveBeenCalledOnce();
    await expect(args.onCopySuccess).not.toHaveBeenCalled();
    await expect(navigator.clipboard.readText()).resolves.toBe(args.shareUrl);
  },
});

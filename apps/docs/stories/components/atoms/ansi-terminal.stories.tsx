import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnsiTerminal } from "~/components/atoms/ansi-terminal";

const esc = "\u001b[";

/**
 * Renders captured CLI output, including ANSI colours, in a terminal frame.
 */
const meta = {
  id: "ui-ansiterminal",
  title: "atoms/AnsiTerminal",
  component: AnsiTerminal,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    input: [
      `${esc}1mStack Effect${esc}0m`,
      `${esc}32m✔${esc}0m Resolved blueprint ${esc}2m(3 modules)${esc}0m`,
      `${esc}33m!${esc}0m package.json already exists ${esc}2m(conflict)${esc}0m`,
      `${esc}31m✖${esc}0m Finalize failed: bun install exited with 1`,
    ].join("\n"),
  },
} satisfies Meta<typeof AnsiTerminal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { title: "stack-effect init" },
};

export const Untitled: Story = {};

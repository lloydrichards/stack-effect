import { AnsiTerminal } from "~/components/atoms/ansi-terminal";
import preview from "../../../.storybook/preview";

/**
 * Renders captured CLI output, including ANSI colours, in a terminal frame.
 */
const meta = preview.meta({
  id: "ui-ansiterminal",
  title: "atoms/AnsiTerminal",
  component: AnsiTerminal,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    input: [
      "\u001b[1mStack Effect\u001b[0m",
      "\u001b[32m✔\u001b[0m Resolved blueprint \u001b[2m(3 modules)\u001b[0m",
      "\u001b[33m!\u001b[0m package.json already exists \u001b[2m(conflict)\u001b[0m",
      "\u001b[31m✖\u001b[0m Finalize failed: bun install exited with 1",
    ].join("\n"),
  },
});

export const Default = meta.story({
  args: { title: "stack-effect init" },
});

export const Untitled = meta.story({});

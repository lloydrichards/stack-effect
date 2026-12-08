import { terminalFor } from "@effect-boxes/storybook/test";
import { HorizontalSelect } from "@repo/tui";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: {
    message: "What kind of target do you want to add?",
    choices: [
      { title: "React Client", value: "client-react" },
      { title: "Server", value: "server" },
      { title: "Shared Package", value: "package" },
    ],
  },
  parameters: { terminal: { columns: 80, rows: 12 } },
  render: HorizontalSelect<string>,
});

export const ChooseTarget = meta.story({});

export const KeyboardSelection = meta.story({
  tags: ["!dev", "!manifest"],
  parameters: { terminal: { columns: 40 } },
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("Shared Package");
    await terminal.press("{ArrowRight}{Enter}");
    await terminal.expectText(/✔[^?]*\?\s*Server/);
    await terminal.restart();
    await terminal.expectText("Shared Package");
  },
});

import { terminalFor } from "@effect-boxes/storybook/test";
import { HorizontalSelect } from "@repo/tui";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: {
    message: "Which database provider should be added?",
    choices: [
      { title: "SQLite", value: "sqlite" },
      { title: "Cloudflare D1", value: "d1" },
      { title: "Postgres", value: "postgres" },
    ],
  },
  parameters: { terminal: { columns: 80, rows: 12 } },
  render: HorizontalSelect<string>,
});

export const Default = meta.story({});

/** Choices wrap onto another row when the terminal gets narrower. */
export const WrappedChoices = meta.story({
  parameters: { terminal: { columns: 52, rows: 14 } },
});

export const ShouldWrapToLastChoice = WrappedChoices.extend({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("⏵ SQLite");
    await terminal.press("{ArrowLeft}");
    await terminal.expectText("⏵ Postgres");
    await terminal.press("{Enter}");
    await terminal.expectText(/✔.*added\?\s+Postgres/);
  },
});

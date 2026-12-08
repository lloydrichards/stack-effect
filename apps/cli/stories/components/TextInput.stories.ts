import { terminalFor } from "@effect-boxes/storybook/test";
import { TextInput } from "@repo/tui";
import { Effect, Schema } from "effect";
import preview from "../../.storybook/preview";
import { ProjectNameInput } from "../../src/flags";

const validate = (value: string) =>
  Schema.decodeEffect(ProjectNameInput)(value).pipe(
    Effect.mapError((error) => error.message),
  );

const meta = preview.meta({
  args: {
    message: "What is your project name?",
    default: "",
  },
  parameters: { terminal: { columns: 88, rows: 12 } },
  render: (args: { message: string; default: string }) =>
    TextInput({ ...args, validate }),
});

export const ProjectName = meta.story({});

export const SuggestedName = meta.story({
  args: { default: "my-effect-app" },
});

export const ValidationAndRecovery = meta.story({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("What is your project name?");
    await terminal.press("{Enter}");
    await terminal.expectText("Name cannot be empty");
    await terminal.press("my-app{Enter}");
    await terminal.expectText(/✔\s+What is your project name\?\s+my-app/);
  },
});

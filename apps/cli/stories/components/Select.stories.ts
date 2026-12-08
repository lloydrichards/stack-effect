import { terminalFor } from "@effect-boxes/storybook/test";
import { Select } from "@repo/tui";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: {
    message: "Which target do you want to edit?",
    choices: [
      { title: "client-react/web  [client-react-http-api]", value: "web" },
      { title: "server/api  [server-http-api]", value: "api" },
    ],
  },
  parameters: { terminal: { columns: 80, rows: 10 } },
  render: Select<string>,
});

export const EditExistingTarget = meta.story({});

export const ReceiveImpliedModule = meta.story({
  args: {
    message:
      'Module "HTTP API Client" implies "server-http-api". Which server target should receive it?',
    choices: [
      { title: "server/api", value: "api" },
      { title: "server/internal", value: "internal" },
    ],
  },
});

export const WrapToLastTarget = meta.story({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText(/⏵ client-react\/web/);
    await terminal.press("{ArrowUp}");
    await terminal.expectText(/⏵ server\/api/);
    await terminal.press("{Enter}");
    await terminal.expectText(/✔[^?]*\?\s*server\/api/);
  },
});

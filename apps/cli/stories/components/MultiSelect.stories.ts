import { terminalFor } from "@effect-boxes/storybook/test";
import { MultiSelect } from "@repo/tui";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: {
    message: "Finalize scripts to run:",
    groups: [
      { key: "config", label: "Install & Format" },
      { key: "post-finalize", label: "Post-Finalize" },
    ],
    choices: [
      {
        title: "bun install",
        value: "install",
        group: "config",
        selected: true,
      },
      {
        title: "bun run format",
        value: "format",
        group: "config",
        selected: true,
      },
      {
        title: "bun run db:migrate, in packages/db",
        value: "migrate",
        group: "post-finalize",
        selected: true,
      },
    ],
  },
  parameters: { terminal: { columns: 80, rows: 14 } },
  render: MultiSelect<string>,
});

export const OfficialFinalizeScripts = meta.story({});

export const CustomCatalogScripts = meta.story({
  args: {
    groups: [
      { key: "team-tools", label: "From Team Tools" },
      { key: "config", label: "Install & Format" },
    ],
    choices: [
      {
        title: "bun run setup:workspace",
        value: "setup",
        description: "team-workspace",
        group: "team-tools",
      },
      { title: "bun install", value: "install", group: "config" },
    ],
  },
});

export const OptionalDeveloperExtras = meta.story({
  args: {
    message: "Developer experience extras (optional)",
    groups: [],
    choices: [
      {
        title: "Dev Container",
        value: "workspace-devenv-devcontainer",
        description: "VS Code and Codespaces development container",
      },
      { title: "Nix Flake", value: "workspace-devenv-nix-flake" },
      { title: "Husky + lint-staged", value: "workspace-devenv-husky" },
    ],
  },
});

export const DeselectFinalizeFormat = meta.story({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("(3/3)");
    await terminal.press("{ArrowDown} ");
    await terminal.expectText("(2/3)");
    await terminal.press("{Enter}");
    await terminal.expectText(
      /✔ Finalize scripts to run:\s+bun install,\s+bun run db:migrate/,
    );
  },
});

import { terminalFor } from "@effect-boxes/storybook/test";
import { Confirm } from "@repo/tui";
import { Box } from "effect-boxes";
import preview from "../../.storybook/preview";
import { ConflictDiff } from "../../src/components/ConflictDiff";
import {
  formatPlan,
  fromContributors,
} from "../../src/components/ScaffoldTree";
import { fileOverride, fileOverridePlan } from "../fixtures/http-api";

const changes = Box.vcat(
  [
    "Create apps/server/package.json",
    "Create apps/server/src/index.ts",
    "Create apps/server/tsconfig.json",
    "Modify package.json",
    "Modify stack.effect.json",
  ].map((change) => Box.text(change)),
  Box.left,
);

const meta = preview.meta({
  args: {
    message: "Apply changes?",
    initial: true,
    label: { confirm: "Yes", deny: "No" },
  },
  parameters: { terminal: { columns: 72, rows: 14 } },
  render: Confirm,
});

export const ApplyChanges = meta.story({
  render: (args) => Confirm({ ...args, children: changes }),
});

export const Reinitialize = meta.story({
  args: {
    message: "Re-initialize? This will overwrite stack.effect.json.",
    initial: false,
    label: { confirm: "Re-initialize", deny: "Cancel" },
  },
});

export const ReviewFileOverride = meta.story({
  args: {
    message: `Conflict at ${fileOverride.path}: ${fileOverridePlan.conflicts.map((conflict) => `${conflict._tag}${fromContributors(conflict)}`).join(", ")}. Override?`,
    initial: false,
  },
  render: (args) => {
    const { title, summary, tree, legend } = formatPlan(fileOverridePlan);

    const plan = Box.vsep(
      [Box.text(title), Box.text(summary), tree, legend],
      1,
      Box.left,
    );

    const diff = ConflictDiff({ ...fileOverride, width: 60 });

    return Confirm({ ...args, children: Box.vsep([diff, plan], 1, Box.left) });
  },
});

export const SkipFileOverride = ReviewFileOverride.extend({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("DocumentedApi.ts");
    await terminal.press("{Enter}");
    await terminal.expectText(/✔[^?]*Override\?\s*No/);
  },
});

export const ScrollAndConfirm = ApplyChanges.extend({
  tags: ["!dev", "!manifest"],
  play: async (context) => {
    const terminal = await terminalFor(context);
    await terminal.expectText("Create apps/server/package.json");
    await terminal.press("{ArrowDown}");
    await terminal.expectText("Modify stack.effect.json");
    await terminal.press("{Enter}");
    await terminal.expectText(/✔\s+Apply changes\?\s+Yes/);
  },
});

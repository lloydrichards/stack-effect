import preview from "../../.storybook/preview";
import { NextStepsPreview } from "../../src/components/NextStepsPreview";

const meta = preview.meta({
  args: {
    steps: ["bun install", "bun run dev"],
    skippedScripts: [],
    width: 80,
  },
  argTypes: {
    width: { control: { type: "number", min: 48, step: 1 } },
  },
  render: NextStepsPreview,
});

export const ProjectSetup = meta.story({});

export const WithSkippedScripts = meta.story({
  args: {
    skippedScripts: [
      { label: "Install dependencies", command: "bun install" },
      { label: "Initialize Git repository", command: "git init" },
    ],
  },
});

import { expect } from "storybook/test";
import preview from "../../.storybook/preview";
import { ConflictDiff } from "../../src/components/ConflictDiff";

const currentPackage =
  '{\n  "name": "my-app",\n  "scripts": {\n    "test": "bun test"\n  }\n}\n';

const meta = preview.meta({
  args: {
    path: "package.json",
    current: currentPackage,
    overridden:
      '{\n  "name": "my-app",\n  "scripts": {\n    "test": "vitest run"\n  }\n}\n',
    width: 72,
  },
  argTypes: {
    path: { control: "text" },
    current: { control: "text" },
    overridden: { control: "text" },
    width: { control: { type: "number", min: 20, step: 1 } },
  },
  render: ConflictDiff,
});

export const FileOverride = meta.story({
  play: async ({ canvas }) => {
    const terminal = canvas.getByRole("region", { name: "File Override" });
    await expect(terminal).toHaveTextContent(/-\s*"test": "bun test"/);
    await expect(terminal).toHaveTextContent(/\+\s*"test": "vitest run"/);
    await expect(terminal).toHaveStyle({ whiteSpace: "pre" });
  },
});

export const WrappedDiff = meta.story({
  args: { width: 20 },
});

export const UnchangedFile = meta.story({
  args: { overridden: currentPackage },
});

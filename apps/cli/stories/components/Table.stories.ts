import { Table } from "@repo/tui";
import { Box } from "effect-boxes";
import preview from "../../.storybook/preview";

const meta = preview.meta({
  args: { target: "React Client", modules: ["HTTP API Client"] },
  render: ({ target, modules }) =>
    Table(
      [
        { header: "Target", width: 18 },
        { header: "Modules", width: 24 },
      ],
      [
        [Box.text(target), Box.para(modules.join("\n"), Box.left, 24)],
        [Box.text("Server"), Box.text("HTTP API Endpoints")],
      ],
    ),
});

export const Default = meta.story({});

/** Keep the next target aligned below every module in the first row. */
export const MultipleModules = meta.story({
  args: { modules: ["HTTP API Client", "Web Worker RPC"] },
});

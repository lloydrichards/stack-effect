import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen } from "storybook/test";
import { CatalogCanvasPanel } from "~/components/organisms/catalog-canvas-panel";

const rows = [
  {
    name: "official",
    url: "https://catalogs.example.dev/official.json",
    enabled: true,
  },
  {
    name: "labs",
    url: "https://catalogs.example.dev/labs.json",
    enabled: true,
  },
  {
    name: "author",
    url: "https://catalogs.example.dev/author.json",
    enabled: false,
  },
];

const custom = {
  name: "team-integrations",
  url: "https://catalogs.example.dev/team-integrations.json",
  enabled: false,
  awaitingApproval: true,
};

const meta = {
  title: "organisms/CatalogCanvasPanel",
  id: "components-organisms-catalog-canvas-panel",
  component: CatalogCanvasPanel,
  args: {
    open: true,
    rows,
    counts: { targets: 13, modules: 146 },
    highlighted: undefined,
    onOpenChange: fn(),
    onHighlight: fn(),
    onToggle: fn(),
    onAdd: fn(() => undefined),
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    const [catalogs, setCatalogs] = useState(args.rows);
    const [highlighted, setHighlighted] = useState(args.highlighted);

    return (
      <div className="w-72">
        <CatalogCanvasPanel
          {...args}
          open={open}
          rows={catalogs}
          highlighted={
            catalogs.find(
              ({ enabled, name }) => enabled && name === highlighted,
            )?.name
          }
          onOpenChange={(next) => {
            args.onOpenChange(next);
            setOpen(next);
          }}
          onHighlight={(name) => {
            args.onHighlight(name);
            setHighlighted(highlighted === name ? undefined : name);
          }}
          onToggle={(name, enabled) => {
            args.onToggle(name, enabled);
            setCatalogs(
              catalogs.map((row) =>
                row.name === name
                  ? { ...row, enabled, awaitingApproval: false }
                  : row,
              ),
            );
          }}
        />
      </div>
    );
  },
} satisfies Meta<typeof CatalogCanvasPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "Highlight a catalog",
  play: async ({ args, canvas, userEvent }) => {
    const highlight = canvas.getByRole("button", { name: "Highlight Labs" });

    await userEvent.click(highlight);
    await expect(highlight).toHaveAttribute("aria-pressed", "true");
    await expect(args.onHighlight).toHaveBeenCalledWith("labs");
  },
};

export const AwaitingApproval: Story = {
  name: "Review a custom catalog URL",
  args: { rows: [...rows, custom] },
  play: async ({ canvas, userEvent }) => {
    const review = canvas.getByRole("button", {
      name: "Review source for team-integrations",
    });

    await userEvent.click(review);

    const dialog = await screen.findByRole("dialog", {
      name: "team-integrations registry",
    });

    await expect(dialog).toHaveTextContent(custom.url);
  },
};

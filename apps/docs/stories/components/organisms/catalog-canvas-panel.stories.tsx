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

/** Let readers highlight a catalog or inspect its source before enabling it in Explorer. */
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
  // The panel owns the toggles in this example. The parent supplies the totals.
  argTypes: {
    open: { control: false },
    rows: { control: false },
    highlighted: { control: false },
    triggerRef: { control: false },
    onAdd: { control: false },
    onToggle: { control: false },
    onOpenChange: { control: false },
    onHighlight: { control: false },
  },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    const [catalogs, setCatalogs] = useState(args.rows);
    const [highlighted, setHighlighted] = useState(args.highlighted);

    return (
      <CatalogCanvasPanel
        {...args}
        open={open}
        rows={catalogs}
        highlighted={
          catalogs.find(({ enabled, name }) => enabled && name === highlighted)
            ?.name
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
    );
  },
} satisfies Meta<typeof CatalogCanvasPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A second click clears the highlight without disabling the catalog. */
export const Default: Story = {
  name: "Highlight a catalog",
  play: async ({ args, canvas, userEvent }) => {
    const highlight = canvas.getByRole("button", { name: "Highlight Labs" });

    await userEvent.click(highlight);
    await expect(highlight).toHaveAttribute("aria-pressed", "true");
    await expect(args.onHighlight).toHaveBeenCalledWith("labs");
    await userEvent.click(highlight);
    await expect(highlight).toHaveAttribute("aria-pressed", "false");
  },
};

/** Shared recipes can include a registry URL that readers must approve first. */
export const AwaitingApproval: Story = {
  name: "Review a custom catalog URL",
  args: { rows: [...rows, custom] },
};

export const ShouldEnableReviewedCatalog: Story = {
  ...AwaitingApproval,
  name: "Enable a reviewed catalog",
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const review = canvas.getByRole("button", {
      name: "Review source for team-integrations",
    });

    await userEvent.click(review);

    const dialog = await screen.findByRole("dialog", {
      name: "team-integrations registry",
    });

    await expect(dialog).toHaveTextContent(custom.url);
    await userEvent.click(
      screen.getByRole("button", { name: "Enable catalog" }),
    );
    await expect(args.onToggle).toHaveBeenCalledWith(custom.name, true);
    await expect(
      await canvas.findByRole("button", {
        name: "Highlight team-integrations",
      }),
    ).toBeEnabled();
    const trigger = canvas.getByRole("button", { name: "Explorer" });
    await userEvent.click(trigger);
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
};

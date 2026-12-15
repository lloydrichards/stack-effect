import { Badge } from "~/components/atoms/badge";
import preview from "../../../.storybook/preview";

/** Use a badge for a short status or source label beside the item it describes. */
const meta = preview.meta({
  id: "ui-base-badge",
  title: "atoms/Badge",
  component: Badge,
  tags: ["autodocs"],
  parameters: {
    layout: "centered",
    controls: { include: ["children"] },
    docs: { source: { type: "dynamic" } },
  },
  argTypes: { children: { control: "text" } },
});

/** Use a neutral fill for a source that is up to date. */
export const Default = meta.story({
  name: "Mark a current catalog",
  args: { variant: "secondary", children: "Current" },
});

/** Name the pending decision with an outline treatment. */
export const Outline = meta.story({
  name: "Mark a catalog awaiting confirmation",
  args: { variant: "outline", children: "Awaiting confirmation" },
});

/** Use the destructive treatment when the source failed to load. */
export const Destructive = meta.story({
  name: "Flag a failed catalog",
  args: { variant: "destructive", children: "Failed" },
});

/** Include the last validation date and time when the recipe can still use cached data. */
export const Cached = meta.story({
  name: "Show when the cache was validated",
  args: {
    variant: "destructive",
    children: "Cached · validated Jun 5, 2026, 10:30 AM",
  },
});

/** Place the supplying catalog beside a target or module when several catalogs are selected. */
export const CatalogProvenance = meta.story({
  name: "Name the supplying catalog",
  parameters: { controls: { include: [] } },
  render: () => (
    <div className="flex items-center gap-2 text-sm">
      Cluster Counter
      <Badge variant="outline">
        <code>labs</code>
      </Badge>
    </div>
  ),
});

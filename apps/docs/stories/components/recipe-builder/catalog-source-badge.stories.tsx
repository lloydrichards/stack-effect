import type { Meta, StoryObj } from "@storybook/react-vite";
import { CatalogSourceBadge } from "~/components/recipe-builder/catalog-source-badge";

/** Show the source beside a target or module when more than one catalog is active. */
const meta = {
  title: "recipe-builder/CatalogSourceBadge",
  component: CatalogSourceBadge,
  tags: ["!autodocs"],
  args: { source: "official" },
} satisfies Meta<typeof CatalogSourceBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

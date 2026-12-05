import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Badge } from "~/components/atoms/badge";
import { Button } from "~/components/atoms/button";
import { CatalogCard } from "~/components/molecules/catalog-card";

const meta = {
  title: "molecules/CatalogCard",
  component: CatalogCard,
  parameters: { layout: "padded" },
  argTypes: { name: { control: "text" } },
} satisfies Meta<typeof CatalogCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Pair a selected catalog's current status with its removal action. */
export const SelectedCatalog: Story = {
  name: "Show a selected catalog",
  args: {
    name: "labs",
    url: "https://stack-effect.example.dev/registry/v1/labs.json",
  },
  render: (args) => (
    <CatalogCard {...args}>
      <Badge variant="secondary">Current</Badge>
      <Button
        variant="outline"
        size="sm"
        aria-label="Remove catalog labs"
        onClick={fn()}
      >
        Remove
      </Button>
    </CatalogCard>
  ),
};

/** A dependency can keep the catalog selected and its removal action disabled. */
export const RequiredCatalog: Story = {
  name: "Keep a required catalog selected",
  args: {
    name: "official",
    url: "https://stack-effect.example.dev/registry/v1/catalog.json",
  },
  render: (args) => (
    <CatalogCard {...args}>
      <Badge variant="secondary">Current</Badge>
      <Button
        variant="outline"
        size="sm"
        aria-label="Remove catalog official"
        disabled
      >
        Remove
      </Button>
    </CatalogCard>
  ),
};

/** Show a catalog that can be added to the selection. */
export const AvailableCatalog: Story = {
  name: "Offer a catalog that can be added",
  args: {
    name: "official",
    url: "https://stack-effect.example.dev/registry/v1/catalog.json",
    selected: false,
  },
  render: (args) => (
    <CatalogCard {...args}>
      <Badge variant="outline">Not selected</Badge>
      <Button
        variant="outline"
        size="sm"
        aria-label="Add catalog official"
        onClick={fn()}
      >
        Add
      </Button>
    </CatalogCard>
  ),
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Clock, Lock } from "lucide-react";
import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import { Badge } from "~/components/atoms/badge";
import { Button } from "~/components/atoms/button";
import { Toggle } from "~/components/atoms/toggle";
import { CatalogSwatch } from "~/components/catalog-graph/catalog-marks";
import { CatalogCard } from "~/components/molecules/catalog-card";

const meta = {
  title: "molecules/CatalogCard",
  component: CatalogCard,
  parameters: { layout: "padded" },
  argTypes: { name: { control: "text" } },
} satisfies Meta<typeof CatalogCard>;

export default meta;

type Story = StoryObj<typeof meta>;

const teamRegistry =
  "https://catalogs.example.dev/platform/team-integrations/registry/v1/catalog.json";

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
        variant="ghost-destructive"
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
      <Badge variant="secondary">
        <Lock aria-hidden="true" />
        Required
      </Badge>
      <Button
        variant="ghost-destructive"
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

export const CachedCatalog: Story = {
  name: "Show a cached catalog and its validation time",
  args: {
    name: "team-integrations",
    url: teamRegistry,
    registryNote: "Last validated Dec 5, 10:30",
  },
  render: (args) => (
    <CatalogCard {...args}>
      <Badge variant="secondary">
        <Clock aria-hidden="true" />
        Cached
      </Badge>
      <Button
        variant="ghost-destructive"
        size="sm"
        aria-label="Remove catalog team-integrations"
        onClick={fn()}
      >
        Remove
      </Button>
    </CatalogCard>
  ),
};

export const ExplorerCatalog: Story = {
  name: "Show a catalog in the narrow Explorer rail",
  args: {
    name: "team-integrations",
    url: teamRegistry,
  },
  render: function RenderExplorerCatalog(args) {
    const [checked, setChecked] = useState(true);
    const [highlighted, setHighlighted] = useState(false);

    return (
      <div className="w-34">
        <CatalogCard
          {...args}
          selection={{
            checked,
            onCheckedChange: (next) => {
              setChecked(next);

              if (!next) setHighlighted(false);
            },
          }}
        >
          <Toggle
            aria-label="Highlight team-integrations"
            variant="outline"
            size="icon-sm"
            pressed={highlighted}
            disabled={!checked}
            onPressedChange={setHighlighted}
          >
            <CatalogSwatch index={1} outlined={highlighted} />
          </Toggle>
        </CatalogCard>
      </div>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: "Details for team-integrations",
    });

    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByText(teamRegistry)).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Schema } from "effect";
import { useState } from "react";
import { expect, fn, within } from "storybook/test";
import { buildTargetModuleNodes } from "~/components/recipe-builder/target-selector/target-module-nodes";
import {
  TargetModuleTree,
  TargetModuleTreeEmpty,
  TargetModuleTreeItems,
  TargetModuleTreeLegend,
} from "~/components/recipe-builder/target-selector/target-module-tree";
import { CatalogModule } from "~/workers/recipe-builder/domain";
import { recipeCatalogFixture } from "../../../../test/components/recipe-builder/recipe-fixtures";
import renderSources from "./target-module-tree.stories.tsx?story-renders";

const decodeModule = Schema.decodeUnknownSync(CatalogModule);

const apiClient = decodeModule({
  id: "client-react-http-api",
  title: "HTTP API Client",
  description: "Call a typed HTTP API from a React client.",
  source: "official",
  visibility: "public",
  dependencies: [
    {
      _tag: "required-module",
      target: { kind: "package", name: "domain" },
      moduleId: "domain-api-contracts",
    },
  ],
  implies: [{ targetKind: "server", moduleId: "server-http-api" }],
  children: [],
  conflictsWith: ["client-react-http-api-worker"],
});

const workerClient = decodeModule({
  id: "client-react-http-api-worker",
  title: "Worker API Client",
  description: "Call a typed HTTP API hosted in a Cloudflare Worker.",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

const contracts = decodeModule({
  id: "domain-api-contracts",
  title: "HTTP API Contracts",
  description: "Shared schemas and HTTP API definitions.",
  visibility: "internal",
  dependencies: [],
  implies: [],
  children: [],
});

const endpoints = decodeModule({
  id: "server-http-api",
  title: "HTTP API Endpoints",
  description: "Expose HTTP API endpoints on the server.",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

const moduleOwner = { kind: "client-react", name: "web" };

type StoryArgs = Omit<
  Parameters<typeof buildTargetModuleNodes>[0],
  "attached" | "requiredModuleIds" | "supported"
>;

const meta = {
  title: "recipe-builder/TargetModuleTree",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: {
      disableSaveFromUI: false,
      include: ["disabled", "Initial selection"],
    },
    docs: { source: { code: renderSources["RenderTargetModuleTree"] } },
  },
  argTypes: {
    selected: {
      name: "Initial selection",
      control: "check",
      options: [apiClient.id],
    },
  },
  decorators: (Story, { args }) => (
    <div className="p-4">
      <Story key={args.selected.join(",")} />
    </div>
  ),
  args: {
    roots: [apiClient],
    modules: [apiClient],
    disabled: false,
    catalog: undefined,
    moduleOwner,
    selected: [apiClient.id],
    supportSelections: [],
    onToggleModule: fn(),
    onToggleSupportModule: fn(),
  },
  render: function RenderTargetModuleTree(args) {
    const [selected, setSelected] = useState(args.selected);

    const nodes = buildTargetModuleNodes({
      ...args,
      supported: () => true,
      requiredModuleIds: new Set<string>(),
      selected,
      attached: args.modules.filter(({ id }) => selected.includes(id)),
      onToggleModule: (module) => {
        setSelected((current) =>
          current.includes(module.id)
            ? current.filter((id) => id !== module.id)
            : [...current, module.id],
        );
        args.onToggleModule(module);
      },
    });

    return (
      <TargetModuleTree empty={nodes.length === 0} disabled={args.disabled}>
        <TargetModuleTreeLegend />
        <TargetModuleTreeItems nodes={nodes} />
        <TargetModuleTreeEmpty>
          No optional modules for this target.
        </TargetModuleTreeEmpty>
      </TargetModuleTree>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** See the modules Builder automatically includes for a selected client. */
export const Default: Story = {
  args: {
    catalog: {
      sources: [
        ...recipeCatalogFixture.sources,
        {
          name: "labs",
          sourceUrl: "https://docs.example.test/registry/v1/labs.json",
          requires: [],
          freshness: "current",
        },
      ],
      targets: [
        {
          kind: TargetKind.make("server"),
          defaultName: "api",
          title: "Server",
          description: "A backend application.",
          requiredModules: [],
        },
      ],
      targetModules: [
        {
          owner: TargetIdentity.make({
            kind: TargetKind.make("package"),
            name: "domain",
          }),
          modules: [contracts],
        },
        {
          owner: TargetIdentity.make({
            kind: TargetKind.make("server"),
            name: "api",
          }),
          modules: [endpoints],
        },
      ],
    },
  },
};

export const ShouldToggleDependencies: Story = {
  ...Default,
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const client = canvas.getByRole("checkbox", {
      name: "HTTP API Client official",
    });

    const listLabel = { name: "Dependencies of HTTP API Client" };
    const included = within(canvas.getByRole("list", listLabel));
    await expect(client).toBeChecked();
    await expect(included.getByText("HTTP API Contracts")).toBeVisible();
    await expect(included.getByText("HTTP API Endpoints")).toBeVisible();
    await expect(included.queryByRole("checkbox")).not.toBeInTheDocument();

    await userEvent.tab();
    await expect(client).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect(args.onToggleModule).toHaveBeenCalledWith(apiClient);
    await expect(client).not.toBeChecked();
    await expect(canvas.queryByRole("list", listLabel)).not.toBeInTheDocument();
    await userEvent.click(canvas.getByText("HTTP API Client", { exact: true }));
    await expect(client).toBeChecked();
    await expect(canvas.getByRole("list", listLabel)).toBeVisible();
  },
};

/** Explain the conflict beside the unavailable module. */
export const ConflictingChoice: Story = {
  name: "Explain why a module conflicts",
  args: {
    roots: [apiClient, workerClient],
    modules: [apiClient, workerClient],
  },
};

export const ShouldReleaseConflictingChoice: Story = {
  ...ConflictingChoice,
  name: "Release a conflicting choice",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const client = canvas.getByRole("checkbox", { name: apiClient.title });
    const worker = canvas.getByRole("checkbox", { name: workerClient.title });
    await expect(worker).toHaveAttribute("aria-disabled", "true");
    await expect(worker).toHaveAccessibleDescription(
      "Conflicts with HTTP API Client.",
    );

    await userEvent.click(client);
    await expect(worker).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(client);
    await expect(worker).toHaveAttribute("aria-disabled", "true");
  },
};

export const NoOptionalModules: Story = {
  parameters: { controls: { disable: true } },
  args: { roots: [], modules: [], selected: [] },
};

export const ShouldKeepDetailsBesideLabels: Story = {
  ...Default,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const included = within(
      canvas.getByRole("list", { name: "Dependencies of HTTP API Client" }),
    );

    const title = canvas.getByText(apiClient.title, { exact: true });
    const badge = canvas.getByText("official", { exact: true });

    const badgeGap =
      badge.getBoundingClientRect().left - title.getBoundingClientRect().right;

    await expect(badgeGap).toBeGreaterThanOrEqual(0);
    await expect(badgeGap).toBeLessThanOrEqual(16);

    for (const [scope, moduleTitle, precedingText] of [
      [canvas, apiClient.title, "official"],
      [included, contracts.title, contracts.title],
    ] as const) {
      const preceding = scope.getByText(precedingText, { exact: true });

      const details = scope.getByRole("button", {
        name: `Details for ${moduleTitle}`,
      });

      const precedingBounds = preceding.getBoundingClientRect();
      const detailsBounds = details.getBoundingClientRect();
      const gap = detailsBounds.left - precedingBounds.right;
      await expect(gap).toBeGreaterThanOrEqual(0);
      await expect(gap).toBeLessThanOrEqual(12);
      await expect(detailsBounds.top).toBeLessThan(precedingBounds.bottom);
    }
  },
};

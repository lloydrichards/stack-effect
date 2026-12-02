import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Schema } from "effect";
import { useState, type ReactNode } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  buildTargetModuleNodes,
  type TargetModuleNode,
} from "~/components/recipe-builder/target-selector/target-module-nodes";
import {
  TargetModuleTree,
  TargetModuleTreeChildren,
  TargetModuleTreeEmpty,
  TargetModuleTreeItems,
  TargetModuleTreeLegend,
  TargetModuleTreeRow,
} from "~/components/recipe-builder/target-selector/target-module-tree";
import { CatalogModule } from "~/workers/recipe-builder/domain";
import renderSources from "./target-module-tree.stories.tsx?story-renders";

const decodeModule = Schema.decodeUnknownSync(CatalogModule);
const apiClient = decodeModule({
  id: "client-react-http-api",
  title: "HTTP API Client",
  description: "Call a typed HTTP API from a React client.",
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
  title: "HTTP API Client (Cloudflare Worker)",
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

type StoryArgs = Omit<Parameters<typeof buildTargetModuleNodes>[0], "attached">;

const meta = {
  title: "recipe-builder/TargetModuleTree",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderTargetModuleTree"] } },
  },
  decorators: (Story) => (
    <div className="bg-background p-4">
      <Story />
    </div>
  ),
  args: {
    roots: [apiClient],
    modules: [apiClient],
    disabled: false,
    supported: () => true,
    catalog: undefined,
    moduleOwner,
    requiredModuleIds: new Set<string>(),
    selected: [apiClient.id],
    supportSelections: [],
    onToggleModule: fn(),
    onToggleSupportModule: fn(),
  },
  render: function RenderTargetModuleTree(args) {
    const [selected, setSelected] = useState(args.selected);
    const nodes = buildTargetModuleNodes({
      ...args,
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

    const renderNode = (node: TargetModuleNode): ReactNode => (
      <li key={node.key}>
        <TargetModuleTreeRow node={node} />
        {node.children.length > 0 && (
          <TargetModuleTreeChildren
            aria-label={`Dependencies of ${node.title}`}
          >
            {node.children.map(renderNode)}
          </TargetModuleTreeChildren>
        )}
      </li>
    );

    return (
      <TargetModuleTree empty={nodes.length === 0} disabled={args.disabled}>
        <TargetModuleTreeLegend />
        <TargetModuleTreeItems>{nodes.map(renderNode)}</TargetModuleTreeItems>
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
      sources: [],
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
  play: async ({ canvas }) => {
    const client = canvas.getByRole("checkbox", { name: "HTTP API Client" });
    const listLabel = { name: "Dependencies of HTTP API Client" };
    const included = within(canvas.getByRole("list", listLabel));
    await expect(client).toBeChecked();
    await expect(included.getByText("HTTP API Contracts")).toBeVisible();
    await expect(included.getByText("HTTP API Endpoints")).toBeVisible();
    await expect(included.queryByRole("checkbox")).not.toBeInTheDocument();

    client.focus();
    await userEvent.keyboard(" ");
    await expect(canvas.queryByRole("list", listLabel)).not.toBeInTheDocument();
    await userEvent.keyboard(" ");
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
  play: async ({ canvas }) => {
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
  args: { roots: [], modules: [], selected: [] },
};

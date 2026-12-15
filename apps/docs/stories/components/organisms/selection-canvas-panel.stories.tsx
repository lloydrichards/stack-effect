import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import type { GraphData } from "~/components/catalog-graph/data";
import {
  indexSelectionEdges,
  selectionPaths,
} from "~/components/catalog-graph/selection-projection";
import { SelectionCanvasPanel } from "~/components/organisms/selection-canvas-panel";
import {
  webFetchGraph,
  webFetchIds,
} from "../../../test/components/catalog-graph/web-fetch-selection";

const graph: GraphData = {
  nodes: [
    { id: "cli", title: "CLI", kind: "target", templateLines: 30 },
    {
      id: "command",
      title: "Cluster Counter Command",
      kind: "module",
      templateLines: 40,
    },
    {
      id: "api",
      title: "Cluster Counter API",
      kind: "module",
      templateLines: 52,
    },
    {
      id: "mcp-app",
      title: "Cluster Counter MCP App",
      kind: "module",
      templateLines: 36,
    },
    { id: "mcp", title: "MCP Server", kind: "target", templateLines: 80 },
    { id: "hello", title: "Hello Command", kind: "module", templateLines: 18 },
  ],
  links: [
    { source: "command", target: "cli", kind: "supportedOn" },
    { source: "command", target: "api", kind: "requiredModule" },
    { source: "api", target: "mcp-app", kind: "requiredModule" },
    { source: "mcp-app", target: "mcp", kind: "supportedOn" },
    { source: "cli", target: "hello", kind: "requiredModule" },
  ],
};

const edges = indexSelectionEdges(graph.links);
const recipe = new Set(["cli", "mcp"]);

/** Show the paths between selected targets and modules, including their locked requirements. */
const meta = {
  title: "organisms/SelectionCanvasPanel",
  // Preserve the existing direct Storybook links.
  id: "components-catalog-graph-canvas-inspectors",
  component: SelectionCanvasPanel,
  args: {
    graph,
    ids: recipe,
    pathLinks: selectionPaths(edges, recipe),
    remove: fn(),
    clear: fn(),
    reset: fn(),
    inspect: fn(),
    focusNode: fn(),
    hovered: undefined,
    reveal: undefined,
    catalogTrigger: { current: null },
  },
  parameters: {
    layout: "centered",
    // Selection, focus and path links all come from the same graph fixture.
    controls: { disable: true },
    viewport: {
      options: {
        phone: {
          name: "Phone",
          styles: { width: "320px", height: "844px" },
        },
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-72 max-w-full">
        <Story />
      </div>
    ),
  ],
  render: function Render(args) {
    const [ids, setIds] = useState(args.ids);
    const adjacency = indexSelectionEdges(args.graph.links);
    const [inspected, inspect] = useState<string>();
    const [focused, focusNode] = useState<string>();

    return (
      <SelectionCanvasPanel
        {...args}
        ids={ids}
        pathLinks={selectionPaths(adjacency, ids)}
        remove={(id) => {
          args.remove(id);
          setIds(new Set([...ids].filter((value) => value !== id)));
        }}
        clear={() => {
          args.clear();
          setIds(new Set());
        }}
        reset={() => {
          args.reset?.();
          setIds(
            args.ids.size === 0
              ? new Set(
                  args.graph.nodes
                    .filter(({ kind }) => kind === "target")
                    .map(({ id }) => id),
                )
              : args.ids,
          );
        }}
        hovered={inspected ?? focused}
        reveal={focused}
        inspect={(id) => {
          args.inspect(id);
          inspect(id);
        }}
        focusNode={(id) => {
          args.focusNode(id);
          focusNode(id);
        }}
      />
    );
  },
} satisfies Meta<typeof SelectionCanvasPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Readers can remove selected items while their requirements stay locked. */
export const Default: Story = {
  name: "Selected route and automatic requirement",
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("list", { name: "Selection branches" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("img", { name: "Automatically included requirement" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Remove Hello Command" }),
    ).toBeNull();

    await expect(canvas.queryByRole("region", { name: "Explorer" })).toBeNull();
  },
};

/** Web Fetch connects modules from two catalogs in one recipe. */
export const WebFetch: Story = {
  tags: ["!manifest"],
  args: {
    graph: webFetchGraph,
    ids: webFetchIds,
  },
};

export const KeyboardRemoval: Story = {
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const remove = canvas.getByRole("button", { name: "Remove MCP Server" });

    await userEvent.hover(remove);
    await expect(args.inspect).toHaveBeenCalledWith("mcp");
    remove.focus();
    await expect(args.focusNode).toHaveBeenCalledWith("mcp");
    await userEvent.keyboard("{Enter}");
    await expect(remove).not.toBeInTheDocument();
    await expect(args.remove).toHaveBeenCalledWith("mcp");
    await expect(
      canvas.getByRole("button", { name: /^Selection/u }),
    ).toHaveFocus();
  },
};

/** Keep each branch legible when the Explorer rail narrows on a phone. */
export const NarrowRail: Story = {
  decorators: [
    (Story) => (
      <div className="w-33">
        <Story />
      </div>
    ),
  ],
  globals: { theme: "dark", viewport: { value: "phone", isRotated: false } },
  play: async ({ canvas }) => {
    const list = canvas.getByRole("list", { name: "Selection branches" });
    const panel = canvas.getByRole("region", { name: "Selection" });
    const trigger = canvas.getByRole("button", { name: /^Selection/u });
    const clear = canvas.getByRole("button", { name: "Clear all" });

    await expect(trigger.scrollWidth).toBeLessThanOrEqual(trigger.clientWidth);
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    await expect(clear.getBoundingClientRect().right).toBeLessThanOrEqual(
      panel.getBoundingClientRect().right,
    );

    const cli = list.querySelector('[data-node-id="cli"]');
    const command = list.querySelector('[data-node-id="command"]');
    const hello = list.querySelector('[data-node-id="hello"]');
    const guide = hello?.parentElement?.querySelector(":scope > span");

    if (!cli || !command || !hello || !guide)
      throw new Error("Missing the Selection fork");

    await expect(command.getBoundingClientRect().left).toBe(
      cli.getBoundingClientRect().left,
    );
    await expect(hello.getBoundingClientRect().left).toBeGreaterThan(
      cli.getBoundingClientRect().left,
    );
    await expect(getComputedStyle(guide).borderInlineStartWidth).toBe("2px");
    await expect(getComputedStyle(guide).borderInlineStartStyle).toBe("solid");

    const forkStrokes = Array.from(
      hello.querySelectorAll(':scope > [aria-hidden="true"] > span'),
      (connector) => getComputedStyle(connector).borderBlockStartStyle,
    );

    await expect(forkStrokes).toEqual(["dashed"]);
  },
};

/** Clearing the selection keeps the original recipe available to restore. */
export const ClearedRecipe: Story = {
  args: { ids: new Set(), pathLinks: new Set() },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByText("No targets or modules selected."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Clear all" }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Reset to recipe" }),
    );
    await expect(
      canvas.getByRole("button", { name: "Remove CLI" }),
    ).toBeVisible();
    await expect(args.reset).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Clear all" }));
    await expect(args.clear).toHaveBeenCalledOnce();
  },
};

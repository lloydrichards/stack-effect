import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import type { GraphData, GraphNode } from "~/components/catalog-graph/data";
import {
  indexSelectionEdges,
  projectSelection,
  selectionPaths,
} from "~/components/catalog-graph/selection-projection";
import { SelectionTree } from "~/components/molecules/selection-tree";
import renderSources from "./selection-tree.stories.tsx?story-renders";

const CLI = "target:cli";
const REACT = "target:client-react";
const DOCS = "target:docs";
const WORKSPACE = "target:workspace";
const VITE = "module:config-typescript-vite";
const HELLO = "module:cli-command-hello";
const DRIVER = "module:cli-chat-driver";
const CHAT = "module:client-react-chat";
const CONTRACTS = "module:domain-chat-contracts";
const QUEUE = "module:cli-persisted-queue";
const APIS = "module:workspace-cli-persisted-queue-effect-apis";
const CAFE = "module:workspace-alchemy-cafe";
const JOB = "module:domain-summary-job";
const SQLITE = "module:package-db-sqlite";

const labels = new Map([
  [WORKSPACE, "Project Initialization"],
  [REACT, "React Client"],
  [DOCS, "Documentation Site"],
  [CLI, "CLI"],
  [VITE, "Vite TypeScript Preset"],
  [CONTRACTS, "AI Chat Contracts"],
  [CHAT, "AI Chat"],
  [CAFE, "CAFE Starter"],
  [SQLITE, "SQLite Database"],
  [HELLO, "Hello Command"],
  [DRIVER, "Chat Driver"],
  [APIS, "Persisted Queue Effect APIs"],
  [JOB, "Text Summary Job"],
  [QUEUE, "Persisted Queue"],
]);

// Induced edges from the Official and Labs catalog for the three selections below.
const graph: GraphData = {
  nodes: Array.from(labels, ([id, title]): GraphNode => ({
    id,
    title,
    kind: id.startsWith("target:") ? "target" : "module",
    templateLines: 0,
  })),
  links: [
    { source: VITE, target: REACT, kind: "supportedOn" },
    { source: VITE, target: DOCS, kind: "supportedOn" },
    { source: CHAT, target: REACT, kind: "supportedOn" },
    { source: CHAT, target: CONTRACTS, kind: "requiredModule" },
    { source: CAFE, target: WORKSPACE, kind: "supportedOn" },
    { source: CAFE, target: VITE, kind: "requiredModule" },
    { source: HELLO, target: CLI, kind: "supportedOn" },
    { source: DRIVER, target: CLI, kind: "supportedOn" },
    { source: DRIVER, target: CONTRACTS, kind: "requiredModule" },
    { source: APIS, target: WORKSPACE, kind: "supportedOn" },
    { source: QUEUE, target: CLI, kind: "supportedOn" },
    { source: QUEUE, target: APIS, kind: "requiredModule" },
    { source: QUEUE, target: JOB, kind: "requiredModule" },
    { source: QUEUE, target: SQLITE, kind: "requiredModule" },
    { source: REACT, target: VITE, kind: "requiredModule" },
    { source: DOCS, target: VITE, kind: "requiredModule" },
    { source: CLI, target: HELLO, kind: "requiredModule" },
  ],
};

const adjacency = indexSelectionEdges(graph.links);

const examples = {
  straight: [CLI, REACT, DOCS, HELLO],
  branches: [CLI, REACT, DOCS, WORKSPACE],
  sharedRequirement: [CLI, REACT, DOCS, WORKSPACE, QUEUE],
};

const selection = (example: keyof typeof examples) => {
  const selected = new Set(examples[example]);
  const paths = selectionPaths(adjacency, selected);

  return { selected, ...projectSelection(graph, selected, paths) };
};

const meta = {
  id: "explorer-selection-layouts",
  title: "molecules/SelectionTree",
  component: SelectionTree,
  args: selection("branches"),
  argTypes: {
    selected: { control: false },
    required: { control: false },
    routes: { control: false },
    rowProps: { control: false },
    renderAside: { control: false },
  },
  render: function RenderSelectionTree({
    selected,
    required,
    routes,
    ...slots
  }) {
    return (
      <SelectionTree
        selected={selected}
        required={required}
        routes={routes}
        {...slots}
      />
    );
  },
  decorators: [
    (Story) => (
      <div className="w-72 max-w-full">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: "padded",
    docs: { source: { code: renderSources["RenderSelectionTree"] } },
  },
} satisfies Meta<typeof SelectionTree>;

export default meta;

type Story = StoryObj<typeof meta>;

const row = (tree: HTMLElement, id: string) => {
  const element = tree.querySelector<HTMLElement>(`[data-node-id="${id}"]`);

  if (!element) throw new Error(`Missing Selection row for ${id}`);

  return element;
};

/** Follow the main line past the nested branches to see which modules share a path. */
export const ContinuousMainGuide: Story = {
  play: async ({ canvas }) => {
    const tree = canvas.getByRole("list", { name: "Selection branches" });
    const cli = row(tree, CLI);
    const driver = row(tree, DRIVER);
    const queue = row(tree, QUEUE);
    const workspace = row(tree, WORKSPACE);

    await expect(cli.nextElementSibling).toContainElement(queue);
    await expect(cli.nextElementSibling).toContainElement(workspace);
    await expect(cli.nextElementSibling).not.toContainElement(driver);
    await expect(driver.getBoundingClientRect().left).toBe(
      cli.getBoundingClientRect().left,
    );
    await expect(queue.getBoundingClientRect().left).toBeGreaterThan(
      cli.getBoundingClientRect().left,
    );
    await expect(workspace.getBoundingClientRect().left).toBe(
      queue.getBoundingClientRect().left,
    );
  },
};

/** Keep a single path at one level when no branches split off. */
export const StraightPath: Story = {
  name: "Straight selection, one level",
  args: selection("straight"),
  play: async ({ canvas }) => {
    const tree = canvas.getByRole("list", { name: "Selection branches" });

    await expect(tree.querySelectorAll("[data-node-id]")).toHaveLength(8);
    await expect(tree.children).toHaveLength(8);
    await expect(tree.querySelector('[data-slot="tree-group"]')).toBeNull();
  },
};

/** React and the docs site both require the Vite preset. A single lock marks the shared requirement. */
export const SharedRequirement: Story = {
  args: selection("sharedRequirement"),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Vite TypeScript Preset")).toHaveLength(1);
    const tree = canvas.getByRole("list", { name: "Selection branches" });
    await expect(
      within(row(tree, VITE)).getByRole("img", {
        name: "Automatically included requirement",
      }),
    ).toBeVisible();
  },
};

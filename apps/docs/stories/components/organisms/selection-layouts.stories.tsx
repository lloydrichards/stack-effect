import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { expect } from "storybook/test";
import type { GraphData, GraphNode } from "~/components/catalog-graph/data";
import {
  indexSelectionEdges,
  selectionPaths,
} from "~/components/catalog-graph/selection-projection";
import { SelectionCanvasPanel } from "~/components/organisms/selection-canvas-panel";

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

const SelectionPreview = ({ example }: { example: keyof typeof examples }) => {
  const [ids, setIds] = useState(() => new Set(examples[example]));
  const [hovered, setHovered] = useState<string>();
  const catalogTrigger = useRef<HTMLButtonElement>(null);

  return (
    <div className="w-72 max-w-full">
      <SelectionCanvasPanel
        ids={ids}
        graph={graph}
        pathLinks={selectionPaths(adjacency, ids)}
        remove={(id) =>
          setIds(new Set([...ids].filter((value) => value !== id)))
        }
        clear={() => setIds(new Set())}
        reset={() => setIds(new Set(examples[example]))}
        inspect={setHovered}
        focusNode={setHovered}
        hovered={hovered}
        reveal={undefined}
        catalogTrigger={catalogTrigger}
      />
    </div>
  );
};

const meta = {
  id: "explorer-selection-layouts",
  title: "Components/Organisms/Selection Layouts",
  component: SelectionPreview,
  args: { example: "branches" },
  globals: { theme: "dark" },
  parameters: { layout: "padded" },
} satisfies Meta<typeof SelectionPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

const row = (tree: HTMLElement, id: string) => {
  const element = tree.querySelector<HTMLElement>(`[data-node-id="${id}"]`);

  if (!element) throw new Error(`Missing Selection row for ${id}`);

  return element;
};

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

export const StraightPath: Story = {
  name: "Straight selection, one level",
  args: { example: "straight" },
  play: async ({ canvas }) => {
    const tree = canvas.getByRole("list", { name: "Selection branches" });

    await expect(tree.querySelectorAll("[data-node-id]")).toHaveLength(8);
    await expect(tree.children).toHaveLength(8);
    await expect(tree.querySelector('[data-slot="tree-group"]')).toBeNull();
  },
};

export const SharedRequirement: Story = {
  args: { example: "sharedRequirement" },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Vite TypeScript Preset")).toHaveLength(1);
  },
};

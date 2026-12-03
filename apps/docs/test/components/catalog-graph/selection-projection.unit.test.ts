import { expect, test } from "@effect/vitest";
import type {
  GraphData,
  GraphNode,
} from "../../../app/components/catalog-graph/data";
import {
  indexSelectionEdges,
  projectSelection,
  selectionPaths,
} from "../../../app/components/catalog-graph/selection-projection";

test("projects the canvas paths and edge styles through shared branches and disconnected selections", () => {
  const nodes = [
    "cli",
    "driver",
    "contracts",
    "react",
    "foldkit",
    "tools",
    "island",
  ].map((id): GraphNode => ({
    id,
    title: id,
    templateLines: 0,
    kind: ["cli", "react", "foldkit", "island"].includes(id)
      ? "target"
      : "module",
  }));

  const graph: GraphData = {
    nodes,
    links: [
      { source: "driver", target: "cli", kind: "supportedOn" },
      { source: "driver", target: "contracts", kind: "requiredModule" },
      { source: "contracts", target: "react", kind: "supportedOn" },
      { source: "contracts", target: "foldkit", kind: "supportedOn" },
      { source: "cli", target: "tools", kind: "requiredModule" },
    ],
  };

  const selected = new Set(["cli", "foldkit", "react", "island"]);
  const paths = selectionPaths(indexSelectionEdges(graph.links), selected);
  expect(paths).toEqual(new Set(graph.links.slice(0, 4)));
  const { branches, required } = projectSelection(graph, selected, paths);
  expect(required.has("tools")).toBe(true);
  expect(branches.map(({ node }) => node.id)).toEqual(["cli", "island"]);
  const driver = branches[0]?.children.find(({ node }) => node.id === "driver");
  expect(driver?.dependency).toBe(false);
  const contracts = driver?.children[0];
  expect(contracts?.dependency).toBe(true);
  expect(
    contracts?.children.map(({ node, onPath, dependency }) => [
      node.id,
      onPath,
      dependency,
    ]),
  ).toEqual([
    ["foldkit", true, false],
    ["react", true, false],
  ]);
});

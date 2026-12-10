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
  const { routes, required } = projectSelection(graph, selected, paths);

  expect(required.has("tools")).toBe(true);
  expect(routes.map(({ branch }) => branch.node.id)).toEqual(["cli", "island"]);

  const cli = routes[0];
  const driver = cli?.next;
  const contracts = driver?.next;

  expect(cli?.forks.map(({ branch }) => branch.node.id)).toEqual(["tools"]);
  expect(driver?.branch).toMatchObject({
    node: { id: "driver" },
    onPath: true,
    dependency: false,
  });
  expect(contracts?.branch).toMatchObject({
    node: { id: "contracts" },
    onPath: true,
    dependency: true,
  });
  expect(contracts?.next?.branch).toMatchObject({
    node: { id: "foldkit" },
    onPath: true,
    dependency: false,
  });
  expect(
    contracts?.forks.map(({ branch }) => [
      branch.node.id,
      branch.onPath,
      branch.dependency,
    ]),
  ).toEqual([["react", true, false]]);
});

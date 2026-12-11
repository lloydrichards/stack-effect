import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type CatalogEdge,
  type CatalogGraph,
  type CatalogNode,
  isCustomCatalogSource,
} from "@repo/domain/Catalog";
import { Table } from "@repo/tui";
import {
  Array as Arr,
  Console,
  Effect,
  Graph,
  Match,
  Option,
  Order,
  Predicate,
  Result,
} from "effect";
import { Ansi, Box } from "effect-boxes";
import { Command, Flag } from "effect/cli";
import { catalogFlag, rootFlag } from "../flags";
import { CatalogSelection } from "../service/CatalogSelection";

const formatFlag = Flag.Literals("format", ["table", "mermaid", "dot"]).pipe(
  Flag.optional,
  Flag.withDescription("Output format: table (default), mermaid, or dot"),
);

type IndexedNode = readonly [idx: number, node: CatalogNode];

const nodeLabel = Match.type<CatalogNode>().pipe(
  Match.tag("target", (n) => n.definition.kind),
  Match.tag("module", (n) => n.definition.id),
  Match.exhaustive,
);

const collectNodes = (g: CatalogGraph) =>
  Array.from(Graph.entries(Graph.nodes(g)));

const collectEdges = (g: CatalogGraph) =>
  Array.from(Graph.entries(Graph.edges(g)));

const splitByTag = (nodes: ReadonlyArray<IndexedNode>) => ({
  targets: Arr.filter(nodes, ([, n]) => Predicate.isTagged(n, "target")),
  modules: Arr.filter(nodes, ([, n]) => Predicate.isTagged(n, "module")),
});

const labelsOf = (nodes: ReadonlyArray<IndexedNode>) =>
  Arr.map(nodes, ([, n]) => nodeLabel(n)).join(", ");

type RowData = {
  node: CatalogNode;
  supportedOn: ReadonlyArray<string>;
  requires: ReadonlyArray<string>;
  implies: ReadonlyArray<string>;
  childOf: ReadonlyArray<string>;
};

const EDGE_COLUMN = {
  supportedOn: "supportedOn",
  requiredModule: "requires",
  implies: "implies",
  childOf: "childOf",
} satisfies Record<CatalogEdge, keyof RowData>;

const collectRowData = (g: CatalogGraph): Array<RowData> => {
  const edges = collectEdges(g);

  return Arr.map(collectNodes(g), ([idx, node]) => {
    const outgoing = Arr.filter(edges, ([, e]) => e.source === idx);

    const buckets = Arr.groupBy(outgoing, ([, e]) => EDGE_COLUMN[e.data]);

    const resolve = (key: (typeof EDGE_COLUMN)[CatalogEdge]) =>
      Arr.map(buckets[key] ?? [], ([, e]) =>
        Graph.getNode(g, e.target).pipe(
          Option.map(nodeLabel),
          Option.getOrElse(() => "?"),
        ),
      );

    return {
      node,
      supportedOn: resolve("supportedOn"),
      requires: resolve("requires"),
      implies: resolve("implies"),
      childOf: resolve("childOf"),
    };
  });
};

const computeLayers = (g: CatalogGraph): Array<Array<IndexedNode>> => {
  const allNodes = collectNodes(g);
  const allEdges = collectEdges(g);

  const outgoing = Arr.groupBy(allEdges, ([, e]) => String(e.source));

  const topoOrder = Array.from(Graph.indices(Graph.topo(g)));

  const depth = new Map<number, number>();

  for (const idx of topoOrder.reverse()) {
    const deps = (outgoing[String(idx)] ?? []).map(([, e]) => e.target);
    depth.set(
      idx,
      deps.length > 0
        ? Math.max(...deps.map((d) => (depth.get(d) ?? 0) + 1))
        : 0,
    );
  }

  const maxLayer = Math.max(...depth.values(), 0);

  return Arr.filterMap(Arr.range(0, maxLayer), (layerIdx) => {
    const invertedDepth = maxLayer - layerIdx;

    const layer = Arr.filter(
      allNodes,
      ([idx]) => depth.get(idx) === invertedDepth,
    );

    return layer.length > 0 ? Result.succeed(layer) : Result.fail(undefined);
  });
};

const computeClusters = (g: CatalogGraph): Array<Array<IndexedNode>> => {
  const allNodes = collectNodes(g);
  const allEdges = collectEdges(g);

  const nodesByIndex = new Map(allNodes);
  const adj = new Map<number, Set<number>>();

  const link = (from: number, to: number) =>
    adj.set(from, (adj.get(from) ?? new Set()).add(to));

  for (const [, edge] of allEdges) {
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const visited = new Set<number>();

  return Arr.filterMap(allNodes, (start) => {
    if (visited.has(start[0])) return Result.fail(undefined);

    const cluster: Array<IndexedNode> = [];
    const queue = [start];
    visited.add(start[0]);

    for (
      let entry = queue.shift();
      entry !== undefined;
      entry = queue.shift()
    ) {
      cluster.push(entry);

      for (const neighbor of adj.get(entry[0]) ?? []) {
        const node = nodesByIndex.get(neighbor);

        if (node !== undefined && !visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push([neighbor, node]);
        }
      }
    }

    return Result.succeed(cluster);
  });
};

const renderLayers = (g: CatalogGraph) => {
  const layerRows = Arr.map(computeLayers(g), (layer, i) => {
    const { targets, modules } = splitByTag(layer);
    const parts = [labelsOf(targets), labelsOf(modules)].filter(Boolean);

    return Box.hcat(
      [
        Box.text(`Layer ${i}`).pipe(
          Box.alignHoriz(Box.left, 10),
          Box.annotate(Ansi.bold),
        ),
        Box.para(parts.join(", "), Box.left, 90),
      ],
      Box.top,
    );
  });

  return Box.vcat(
    [
      Box.text("Dependency Layers").pipe(Box.annotate(Ansi.bold)),
      Box.text("(layer 0 = foundations, higher = dependents)").pipe(
        Box.annotate(Ansi.dim),
      ),
      Box.emptyBox(0, 1),
      ...layerRows,
    ],
    Box.left,
  );
};

const renderClusters = (g: CatalogGraph) => {
  const clusterRows = Arr.map(computeClusters(g), (cluster, i) => {
    const { targets, modules } = splitByTag(cluster);

    const label =
      labelsOf(targets) || labelsOf(modules.slice(0, 1)) || "unknown";

    const content = labelsOf(modules) || "(none)";

    return Box.vcat(
      [
        Box.text(`Cluster ${i + 1}: ${label}`).pipe(Box.annotate(Ansi.bold)),
        Box.para(`  ${content}`, Box.left, 90).pipe(
          Box.moveRight(2),
          Box.annotate(Ansi.dim),
        ),
      ],
      Box.left,
    );
  });

  return Box.vcat(
    [
      Box.text("Connected Clusters").pipe(Box.annotate(Ansi.bold)),
      Box.text("(independent feature slices)").pipe(
        Box.moveRight(2),
        Box.annotate(Ansi.dim),
      ),
      Box.emptyBox(0, 1),
      ...clusterRows,
    ],
    Box.left,
  );
};

const countEdges = (g: CatalogGraph) => {
  const edges = collectEdges(g);
  const counts = Arr.groupBy(edges, ([, e]) => e.data);

  return {
    supportedOn: (counts["supportedOn"] ?? []).length,
    requiredModule: (counts["requiredModule"] ?? []).length,
    implies: (counts["implies"] ?? []).length,
    childOf: (counts["childOf"] ?? []).length,
  };
};

const renderTable = (
  g: CatalogGraph,
  sourceOf: Option.Option<(node: CatalogNode) => string>,
) => {
  const nodeCount = Graph.nodeCount(g);
  const edgeCount = Graph.edgeCount(g);
  const acyclic = Graph.isAcyclic(g);
  const { targets, modules } = splitByTag(collectNodes(g));
  const edgeCounts = countEdges(g);

  const summary = Box.vcat(
    [
      Box.text("Graph Summary").pipe(Box.annotate(Ansi.bold)),
      Box.emptyBox(0, 1),
      Box.text(
        `Nodes: ${nodeCount} (${targets.length} targets, ${modules.length} modules)`,
      ),
      Box.text(
        `Edges: ${edgeCount} (${edgeCounts.supportedOn} supportedOn, ${edgeCounts.requiredModule} requiredModule, ${edgeCounts.implies} implies, ${edgeCounts.childOf} childOf)`,
      ),
      Box.text(`Acyclic: ${acyclic ? "yes" : "no"}`),
    ],
    Box.left,
  );

  const structureSection = acyclic
    ? Box.vsep([renderLayers(g), renderClusters(g)], 1, Box.left)
    : Box.text("(graph has cycles, structural analysis unavailable)").pipe(
        Box.annotate(Ansi.yellow),
      );

  const columns = [
    { header: "Node", width: 24 },
    { header: "Type", width: 8 },
    { header: "supportedOn →", width: 16 },
    { header: "requires →", width: 16 },
    { header: "implies →", width: 16 },
    { header: "childOf →", width: 16 },
    ...Option.match(sourceOf, {
      onNone: () => [],
      onSome: () => [{ header: "Source", width: 12 }],
    }),
  ];

  const sortedRows = Arr.sortBy(
    Order.mapInput(Order.String, (r: RowData) =>
      Predicate.isTagged(r.node, "target") ? "0" : "1",
    ),
    Order.mapInput(
      Order.String,
      (r: RowData) => Arr.join(r.supportedOn, ", ") || "—",
    ),
    Order.mapInput(Order.String, (r: RowData) => nodeLabel(r.node)),
  )(collectRowData(g));

  const rows = sortedRows.map((r) => [
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.text(nodeLabel(r.node)).pipe(
      Box.annotate(
        // oxlint-disable-next-line typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
        Predicate.isTagged(r.node, "target") ? Ansi.cyan : Ansi.white,
      ),
    ),
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.text(r.node._tag).pipe(
      // oxlint-disable-next-line typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
      Box.annotate(Predicate.isTagged(r.node, "target") ? Ansi.cyan : Ansi.dim),
    ),
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.para(Arr.join(r.supportedOn, "\n") || "—", Box.left, 16).pipe(
      Box.annotate(Ansi.dim),
    ),
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.para(Arr.join(r.requires, "\n") || "—", Box.left, 16).pipe(
      Box.annotate(Ansi.dim),
    ),
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.para(Arr.join(r.implies, "\n") || "—", Box.left, 16).pipe(
      Box.annotate(Ansi.dim),
    ),
    // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
    Box.para(Arr.join(r.childOf, "\n") || "—", Box.left, 16).pipe(
      Box.annotate(Ansi.dim),
    ),
    ...Option.match(sourceOf, {
      onNone: () => [],
      onSome: (source) => [
        // oxlint-disable-next-line typescript/no-unsafe-argument, typescript/no-unsafe-member-access -- The current sortBy call loses the row type.
        Box.text(source(r.node)).pipe(Box.annotate(Ansi.dim)),
      ],
    }),
  ]);

  const table = Table([...columns], rows);

  return Box.vsep(
    [summary, structureSection, Box.emptyBox(0, 1), table],
    1,
    Box.left,
  ).pipe(Box.pad(0, 1), Box.border("rounded"));
};

export const graph = Command.make(
  "graph",
  { format: formatFlag, catalog: catalogFlag, root: rootFlag },
  (flags) =>
    Effect.gen(function* () {
      const catalog = yield* CatalogReader;
      const selection = yield* CatalogSelection;

      // Official-only output stays unchanged; sources appear once custom catalogs are selected.
      const sourceOf = selection.sources.some((source) =>
        isCustomCatalogSource(source.name),
      )
        ? Option.some((node: CatalogNode) =>
            Option.getOrElse(
              catalog.getSource(
                Predicate.isTagged(node, "target")
                  ? { _tag: "target", kind: node.definition.kind }
                  : { _tag: "module", id: node.definition.id },
              ),
              () => "—",
            ),
          )
        : Option.none();

      const g = catalog.toGraph;
      const fmt = Option.getOrElse(flags.format, () => "table" as const);

      const labelWithSource = Option.match(sourceOf, {
        onNone: () => nodeLabel,
        onSome: (source) => (node: CatalogNode) =>
          `${nodeLabel(node)} (${source(node)})`,
      });

      switch (fmt) {
        case "mermaid": {
          yield* Console.log(
            Graph.toMermaid(g, {
              nodeLabel: labelWithSource,
              edgeLabel: (e) => e,
              direction: "LR",
            }),
          );
          break;
        }

        case "dot": {
          yield* Console.log(
            Graph.toGraphViz(g, {
              nodeLabel: labelWithSource,
              edgeLabel: (e) => e,
            }),
          );
          break;
        }

        case "table": {
          yield* Console.log(Box.renderPrettySync(renderTable(g, sourceOf)));
          break;
        }
      }
    }),
).pipe(
  Command.withDescription(
    "Output the catalog dependency graph in table, Mermaid, or DOT format for visualization or tooling.",
  ),
  Command.withShortDescription("Visualize the module dependency graph"),
  Command.withExamples([
    {
      command: "stack-effect graph --format mermaid",
      description: "Output as Mermaid diagram syntax",
    },
    {
      command: "stack-effect graph --format dot | dot -Tsvg -o graph.svg",
      description: "Render as SVG via Graphviz",
    },
  ]),
);

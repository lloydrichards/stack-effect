import type { GraphNode } from "./data";

const BundleContents = ({ nodes }: { nodes: Array<GraphNode> }) => (
  <div className="my-2">
    <p className="font-mono text-xs text-muted-foreground">
      Internal modules in this bundle
    </p>
    <ul className="list-disc ps-4.5">
      {nodes.map((node) => (
        <li key={node.id}>{node.title}</li>
      ))}
    </ul>
  </div>
);

export const CanvasNodePreview = ({
  node,
  bundled,
  pinned,
}: {
  node: GraphNode;
  bundled: Array<GraphNode> | undefined;
  pinned: boolean;
}) => (
  <aside
    className="pointer-events-none absolute top-14 right-4.5 max-h-[calc(100cqh-4.65rem)] w-[min(18rem,30%)] space-y-1 overflow-hidden rounded-md border bg-popover p-4 text-sm wrap-anywhere text-popover-foreground shadow-md data-[pinned=true]:pointer-events-auto data-[pinned=true]:overflow-y-auto data-[pinned=true]:overscroll-contain @max-[50rem]:top-2.25 @max-[50rem]:right-2.25 @max-[50rem]:z-2 @max-[50rem]:max-h-[min(16rem,45cqh)] @max-[50rem]:w-[min(18rem,calc(55%-0.825rem))] @max-[50rem]:group-data-[builder-link=true]/board:top-15"
    aria-label="Node preview"
    data-pinned={pinned}
    tabIndex={pinned ? 0 : undefined}
  >
    <p className="font-mono text-xs text-muted-foreground">
      {[node.internal ? "Internal module" : node.kind, node.source]
        .filter(Boolean)
        .join(" · ")}
    </p>
    <h2 className="font-heading text-base font-semibold">{node.title}</h2>
    {!node.internal && (
      <p className="text-xs text-muted-foreground">
        {node.templateLines.toLocaleString()} template{" "}
        {node.templateLines === 1 ? "line" : "lines"}
      </p>
    )}
    {node.description && <p className="leading-relaxed">{node.description}</p>}
    {bundled && <BundleContents nodes={bundled} />}
  </aside>
);

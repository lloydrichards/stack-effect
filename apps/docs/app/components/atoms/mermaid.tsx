import type { MermaidProps } from "mdx-mermaid/lib/Mermaid";
import { type ComponentType, useEffect, useState } from "react";

const MermaidSource = ({ chart }: MermaidProps) => (
  <div
    className="mermaid whitespace-pre font-mono text-sm"
    data-mermaid-src={chart}
  >
    {chart}
  </div>
);

const config = {
  theme: {
    light: "neutral",
    dark: "dark",
  },
  mermaid: {
    securityLevel: "strict",
    treeView: { showIcons: true },
    themeVariables: {
      treeView: {
        labelColor: "var(--foreground)",
        iconColor: "var(--primary)",
        lineColor: "var(--muted-foreground)",
      },
    },
  },
} as const;

export const Mermaid = (props: MermaidProps) => {
  const [Chart, setChart] = useState<ComponentType<MermaidProps> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("mdx-mermaid/lib/Mermaid").then(({ Mermaid: LoadedChart }) => {
      if (!cancelled) setChart(() => LoadedChart);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="my-6 overflow-x-auto rounded-md border border-border bg-muted/50 p-4 text-foreground dark:bg-muted/30 [&_.mermaid]:m-0 [&_.mermaid]:flex [&_.mermaid]:min-w-max [&_.mermaid]:justify-center [&_.mermaid_svg]:max-w-none"
      role="img"
      aria-label={
        props.chart.trim().startsWith("treeView-beta")
          ? `Directory tree: ${props.chart
              .trim()
              .split("\n")
              .slice(1)
              .map((line) => line.trim())
              .join(", ")}`
          : (props.chart.match(/accTitle:\s*(.+)/)?.[1] ?? "Diagram")
      }
    >
      {Chart ? (
        <Chart config={config} {...props} />
      ) : (
        <MermaidSource {...props} />
      )}
    </div>
  );
};

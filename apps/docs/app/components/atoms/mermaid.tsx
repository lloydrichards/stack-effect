import type { MermaidProps } from "mdx-mermaid/lib/Mermaid";
import { type ComponentType, useEffect, useState } from "react";

const MermaidSource = ({ chart }: MermaidProps) => (
  <div className="mermaid" data-mermaid-src={chart}>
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
      aria-label="Diagram"
    >
      {Chart ? (
        <Chart config={config} {...props} />
      ) : (
        <MermaidSource {...props} />
      )}
    </div>
  );
};

import type { ReactNode } from "react";

export const CatalogCard = ({
  name,
  url,
  selected = true,
  children,
}: {
  readonly name: ReactNode;
  readonly url?: string | undefined;
  readonly selected?: boolean;
  readonly children?: ReactNode;
}) => (
  <div
    data-selected={selected}
    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 data-[selected=false]:border-dashed"
  >
    <div className="min-w-0">
      <p className="font-mono text-sm font-medium">{name}</p>
      {url && (
        <p className="truncate font-mono text-xs text-muted-foreground">
          {url}
        </p>
      )}
    </div>
    {children && <div className="flex items-center gap-2">{children}</div>}
  </div>
);

import type { ReactNode } from "react";

export const SetupSummary = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 border-b pb-2">
    {children}
  </div>
);

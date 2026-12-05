import { Accordion } from "@base-ui/react/accordion";
import type { ReactNode } from "react";

export const TargetPanel = ({
  id,
  children,
}: {
  readonly id: string;
  readonly children?: ReactNode;
}) => (
  <Accordion.Item value={id} render={<li />}>
    {children}
  </Accordion.Item>
);

export const TargetPanelContent = ({ children }: { children: ReactNode }) => (
  <Accordion.Panel className="mb-4 border-l-2 border-primary/40 pl-4">
    {children}
  </Accordion.Panel>
);

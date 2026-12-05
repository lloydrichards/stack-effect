import { Accordion } from "@base-ui/react/accordion";
import type { ReactNode } from "react";
import { Card } from "~/components/atoms/card";

export const TargetPanel = ({
  id,
  children,
}: {
  readonly id: string;
  readonly children?: ReactNode;
}) => (
  <Accordion.Item value={id} render={<Card render={<li />} />}>
    {children}
  </Accordion.Item>
);

export const TargetPanelContent = ({ children }: { children: ReactNode }) => (
  <Accordion.Panel className="min-w-0 px-4 pb-4">{children}</Accordion.Panel>
);

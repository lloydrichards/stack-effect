import { Accordion } from "@base-ui/react/accordion";
import type { ComponentProps, ReactNode } from "react";
import { TargetCard } from "./target-card";

export const TargetPanel = ({
  id,
  action,
  children,
  ...card
}: ComponentProps<typeof TargetCard> & {
  readonly id: string;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <Accordion.Item value={id} render={<li />}>
    <TargetCard {...card} />
    {action}
    <Accordion.Panel className="mb-4 border-l-2 border-primary/40 pl-4">
      {children}
    </Accordion.Panel>
  </Accordion.Item>
);

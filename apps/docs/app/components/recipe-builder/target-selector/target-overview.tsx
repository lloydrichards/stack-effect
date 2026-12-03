import { Accordion } from "@base-ui/react/accordion";
import { useId, type ReactNode, type Ref } from "react";

export const TargetOverview = ({
  children,
  headingRef,
}: {
  readonly children: ReactNode;
  readonly headingRef?: Ref<HTMLHeadingElement>;
}) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-20 font-heading text-xl font-semibold tracking-tight focus:outline-none"
      >
        Your targets
      </h2>
      <p className="text-sm text-muted-foreground">
        Add the apps and packages in your project, then open a target to edit
        its modules.
      </p>
      {children}
    </section>
  );
};

export const TargetOverviewList = ({
  children,
  selectedTargetId,
  onSelectTarget,
}: {
  readonly children: ReactNode;
  readonly selectedTargetId?: string | undefined;
  readonly onSelectTarget: (id: string | undefined) => void;
}) => (
  <Accordion.Root<string>
    render={<ul aria-label="Selected targets" />}
    className="divide-y border-y"
    value={selectedTargetId === undefined ? [] : [selectedTargetId]}
    onValueChange={([id]) => onSelectTarget(id)}
  >
    {children}
  </Accordion.Root>
);

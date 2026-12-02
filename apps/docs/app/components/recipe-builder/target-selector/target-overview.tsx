import { Plus } from "lucide-react";
import { useId, type ReactNode, type Ref } from "react";
import { Button } from "~/components/atoms/button";

export const TargetOverview = ({
  children,
  headingRef,
  onAddTarget,
}: {
  readonly children: ReactNode;
  readonly headingRef?: Ref<HTMLHeadingElement>;
  readonly onAddTarget: () => void;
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
      <ul aria-label="Selected targets" className="divide-y border-y">
        {children}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onAddTarget}>
          <Plus />
          Add another target
        </Button>
      </div>
    </section>
  );
};

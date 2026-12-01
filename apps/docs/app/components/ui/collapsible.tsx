import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const Collapsible = ({ ...props }: CollapsiblePrimitive.Root.Props) => {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
};

const collapsibleTriggerVariants = cva("group", {
  variants: {
    variant: {
      default: "",
      panel:
        "flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 text-left hover:bg-muted/30 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:px-5",
      inline: "flex w-full items-center justify-between text-sm font-semibold",
    },
  },
  defaultVariants: { variant: "default" },
});

const CollapsibleTrigger = ({
  className,
  variant,
  ...props
}: CollapsiblePrimitive.Trigger.Props &
  VariantProps<typeof collapsibleTriggerVariants>) => {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      className={cn(collapsibleTriggerVariants({ variant }), className)}
      {...props}
    />
  );
};

const CollapsibleContent = ({ ...props }: CollapsiblePrimitive.Panel.Props) => {
  return (
    <CollapsiblePrimitive.Panel data-slot="collapsible-content" {...props} />
  );
};

export { Collapsible, CollapsibleContent, CollapsibleTrigger };

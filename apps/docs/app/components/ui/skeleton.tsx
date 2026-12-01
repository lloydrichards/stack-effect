import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const skeletonVariants = cva(
  "animate-pulse bg-muted motion-reduce:animate-none",
  {
    variants: {
      variant: {
        default: "rounded-sm",
        // An avatar or icon placeholder.
        circle: "rounded-full",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

const Skeleton = ({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof skeletonVariants>) => {
  return (
    <div
      data-slot="skeleton"
      className={cn(skeletonVariants({ variant }), className)}
      {...props}
    />
  );
};

export { Skeleton };

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const buttonStyles = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-sm border border-transparent bg-clip-padding text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
        // The nearest positioned ancestor defines the hit area and focus outline.
        "row-link":
          "border-0 font-normal text-primary after:absolute after:inset-0 focus-visible:ring-0 focus-visible:after:outline-2 focus-visible:after:outline-ring active:not-aria-[haspopup]:translate-none data-panel-open:[&>[data-icon=inline-end]]:rotate-180",
        step: "min-h-11 rounded-none border-x-0 border-t-0 border-b-2 text-sm font-normal text-muted-foreground hover:text-foreground aria-[current=step]:border-primary aria-[current=step]:font-medium aria-[current=step]:text-foreground",
        "ghost-destructive":
          "text-muted-foreground hover:bg-muted hover:text-destructive aria-expanded:bg-muted dark:hover:bg-muted/50",
      },
      size: {
        default:
          "h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 lg:h-8",
        xs: "h-11 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 lg:h-6 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-11 gap-1 px-2.5 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 lg:h-7 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 lg:h-9",
        // A page's primary step action, such as Recipe Builder's "Next".
        xl: "h-12 gap-2 px-4 text-sm has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        inline:
          "h-auto min-w-0 shrink justify-start border-0 p-0 text-left font-normal whitespace-normal focus-visible:underline",
        icon: "size-11 lg:size-8",
        "icon-xs": "size-11 lg:size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-compact":
          "size-6 any-pointer-coarse:size-11 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-11 lg:size-7",
        "icon-lg": "size-11 lg:size-9",
        // Icon-only on small screens, icon and label from sm.
        "icon-responsive":
          "size-11 gap-1.5 p-0 has-data-[icon=inline-start]:pl-0 sm:w-auto sm:px-4 sm:has-data-[icon=inline-start]:pl-4",
      },
    },
    compoundVariants: [
      { variant: "step", size: "default", class: "gap-2 px-0" },
      {
        variant: "row-link",
        size: "default",
        class: "h-auto gap-1 px-0 has-data-[icon=inline-end]:pr-0 lg:h-auto",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const buttonVariants = (props?: Parameters<typeof buttonStyles>[0]) =>
  cn(buttonStyles(props));

const Button = ({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonStyles>) => {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
};

export { Button, buttonVariants };

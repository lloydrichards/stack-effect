import { useRender } from "@base-ui/react/use-render";
import { cn } from "~/lib/utils";

export const Card = ({
  className,
  render,
  variant = "default",
  ...props
}: useRender.ComponentProps<"div"> & { variant?: "default" | "padded" }) =>
  useRender({
    defaultTagName: "div",
    render,
    props: {
      "data-slot": "card",
      className: cn(
        "rounded-md bg-card text-card-foreground shadow-xs dark:shadow-none",
        variant === "padded" && "space-y-4 p-5",
        className,
      ),
      ...props,
    },
  });

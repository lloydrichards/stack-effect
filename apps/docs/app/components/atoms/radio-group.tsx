"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cva, type VariantProps } from "class-variance-authority";
import { useId, type ReactNode } from "react";
import { FieldDescription } from "~/components/atoms/field";
import { Label } from "~/components/atoms/label";
import { cn } from "~/lib/utils";

const radioGroupVariants = cva("group/radio-group w-full", {
  variants: {
    layout: {
      list: "grid divide-y border-y",
      inline: "flex flex-wrap gap-x-5 gap-y-2",
      rows: "grid gap-1",
    },
  },
  defaultVariants: { layout: "list" },
});

const RadioGroup = <Value,>({
  className,
  layout = "list",
  ...props
}: RadioGroupPrimitive.Props<Value> &
  VariantProps<typeof radioGroupVariants>) => (
  <RadioGroupPrimitive
    data-slot="radio-group"
    data-layout={layout}
    className={radioGroupVariants({ layout, className })}
    {...props}
  />
);

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The cleanup batch derives this prop from the radio primitive.
const RadioGroupChoice = <Value,>({
  value,
  children,
  disabled,
}: {
  value: Value;
  children: ReactNode;
  disabled?: boolean | undefined;
}) => {
  const id = useId();

  return (
    <FieldPrimitive.Root
      data-slot="radio-group-choice"
      disabled={disabled}
      render={
        <Label
          htmlFor={id}
          className={cn(
            "group/radio-group-choice cursor-pointer text-sm/5 has-data-disabled:cursor-not-allowed",
            "group-data-[layout=list]/radio-group:w-full group-data-[layout=list]/radio-group:items-start group-data-[layout=list]/radio-group:gap-3 group-data-[layout=list]/radio-group:px-2 group-data-[layout=list]/radio-group:py-3 group-data-[layout=list]/radio-group:leading-normal",
            "group-data-[layout=list]/radio-group:hover:bg-muted/30 group-data-[layout=list]/radio-group:has-data-checked:bg-muted/40",
            "group-data-[layout=list]/radio-group:has-[:focus-visible]:outline-2 group-data-[layout=list]/radio-group:has-[:focus-visible]:-outline-offset-2 group-data-[layout=list]/radio-group:has-[:focus-visible]:outline-ring",
            "group-data-[layout=rows]/radio-group:min-h-11 group-data-[layout=rows]/radio-group:items-start group-data-[layout=rows]/radio-group:rounded-md group-data-[layout=rows]/radio-group:px-2 group-data-[layout=rows]/radio-group:py-3",
            "group-data-[layout=rows]/radio-group:has-data-disabled:text-muted-foreground group-data-[layout=rows]/radio-group:hover:not-has-data-disabled:bg-muted/50 group-data-[layout=rows]/radio-group:has-data-checked:bg-primary/10",
            "group-data-[layout=rows]/radio-group:has-[:focus-visible]:outline-2 group-data-[layout=rows]/radio-group:has-[:focus-visible]:-outline-offset-2 group-data-[layout=rows]/radio-group:has-[:focus-visible]:outline-ring forced-colors:group-data-[layout=rows]/radio-group:has-[:focus-visible]:outline-[Highlight]",
          )}
        />
      }
    >
      <RadioPrimitive.Root
        id={id}
        value={value}
        data-slot="radio-group-item"
        className={cn(
          "relative flex aspect-square size-4 shrink-0 rounded-full border border-input outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary",
          "group-data-[layout=list]/radio-group:mt-0.5 group-data-[layout=list]/radio-group:focus-visible:ring-0 group-data-[layout=list]/radio-group:focus-visible:not-data-checked:border-input group-data-[layout=list]/radio-group:focus-visible:data-checked:border-primary",
          "group-data-[layout=rows]/radio-group:mt-0.5 group-data-[layout=rows]/radio-group:focus-visible:ring-0",
        )}
      >
        <RadioPrimitive.Indicator
          data-slot="radio-group-indicator"
          className="flex size-4 items-center justify-center"
        >
          <span className="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground" />
        </RadioPrimitive.Indicator>
      </RadioPrimitive.Root>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {children}
      </span>
    </FieldPrimitive.Root>
  );
};

const RadioGroupChoiceLabel = ({ children }: { children: ReactNode }) => (
  <FieldPrimitive.Label
    data-slot="radio-group-choice-label"
    nativeLabel={false}
    render={<span />}
    className="min-w-0 wrap-anywhere group-data-[layout=list]/radio-group:font-medium"
  >
    {children}
  </FieldPrimitive.Label>
);

const radioGroupChoiceDescriptionVariants = cva("w-full", {
  variants: {
    reveal: {
      selected: "hidden group-has-data-checked/radio-group-choice:block",
      always: "",
    },
  },
  defaultVariants: { reveal: "selected" },
});

const RadioGroupChoiceDescription = ({
  children,
  reveal,
}: { children: ReactNode } & VariantProps<
  typeof radioGroupChoiceDescriptionVariants
>) => (
  // A directly referenced aria-describedby element can be read even when hidden.
  <FieldPrimitive.Description render={<span className="contents" />}>
    <FieldDescription
      className={radioGroupChoiceDescriptionVariants({ reveal })}
      render={<span />}
    >
      {children}
    </FieldDescription>
  </FieldPrimitive.Description>
);

export {
  RadioGroup,
  RadioGroupChoice,
  RadioGroupChoiceDescription,
  RadioGroupChoiceLabel,
};

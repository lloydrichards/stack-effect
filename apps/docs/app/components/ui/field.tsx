import { cva, type VariantProps } from "class-variance-authority";
import { useMemo } from "react";
import { Label } from "~/components/ui/label";
import { Separator } from "~/components/ui/separator";
import { cn } from "~/lib/utils";

const FieldSet = ({
  className,
  ...props
}: React.ComponentProps<"fieldset">) => {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        "flex flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className,
      )}
      {...props}
    />
  );
};

const FieldLegend = ({
  className,
  variant = "legend",
  ...props
}: React.ComponentProps<"legend"> & { variant?: "legend" | "label" }) => {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        "font-medium data-[variant=label]:text-xs data-[variant=legend]:text-sm",
        className,
      )}
      {...props}
    />
  );
};

const fieldGroupVariants = cva(
  "group/field-group @container/field-group flex w-full flex-col gap-5 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
  {
    variants: {
      variant: {
        default: "",
        branch: "gap-0 border-l pl-3",
        outlined: "gap-0 overflow-hidden rounded-md border bg-background",
        // 1px gaps over the border color draw dividers in both lists and grids.
        divided:
          "gap-px overflow-hidden rounded-md border bg-border data-[slot=checkbox-group]:gap-px *:bg-background",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

const FieldGroup = ({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof fieldGroupVariants>) => {
  return (
    <div
      data-slot="field-group"
      data-variant={variant}
      className={cn(fieldGroupVariants({ variant }), className)}
      {...props}
    />
  );
};

const fieldVariants = cva(
  "group/field flex w-full gap-2 data-[invalid=true]:text-destructive",
  {
    variants: {
      orientation: {
        vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
        horizontal:
          "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
        responsive:
          "flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      },
      variant: {
        default: "",
        selection:
          "items-center transition-colors not-data-[disabled=true]:hover:bg-muted/40 data-[selected=true]:bg-muted/25",
      },
      density: {
        default: "",
        comfortable: "",
        compact: "",
      },
    },
    compoundVariants: [
      {
        variant: "selection",
        density: "comfortable",
        className: "min-h-16 px-4 py-2.5",
      },
      {
        variant: "selection",
        density: "compact",
        className: "min-h-11 gap-3 py-1.5",
      },
    ],
    defaultVariants: {
      orientation: "vertical",
      variant: "default",
      density: "default",
    },
  },
);

type FieldProps = React.ComponentProps<"div"> &
  Pick<VariantProps<typeof fieldVariants>, "orientation"> &
  (
    | {
        variant?: "default";
        density?: never;
      }
    | {
        variant: "selection";
        density?: "comfortable" | "compact";
      }
  );

const Field = ({
  className,
  orientation = "vertical",
  variant = "default",
  density,
  ...props
}: FieldProps) => {
  const resolvedDensity = density ?? "default";
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      data-variant={variant}
      data-density={resolvedDensity}
      className={cn(
        fieldVariants({ orientation, variant, density: resolvedDensity }),
        className,
      )}
      {...props}
    />
  );
};

const FieldContent = ({ className, ...props }: React.ComponentProps<"div">) => {
  return (
    <div
      data-slot="field-content"
      className={cn(
        "group/field-content flex flex-1 flex-col gap-0.5 leading-snug",
        className,
      )}
      {...props}
    />
  );
};

const fieldLabelVariants = cva("", {
  variants: {
    variant: {
      default: "",
      // The label of a checkbox, radio, or switch option, at body weight.
      option: "font-normal",
    },
  },
  defaultVariants: { variant: "default" },
});

const FieldLabel = ({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof Label> &
  VariantProps<typeof fieldLabelVariants>) => {
  return (
    <Label
      data-slot="field-label"
      className={cn(
        fieldLabelVariants({ variant }),
        "group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50 group-data-[variant=selection]/field:min-w-0 group-data-[variant=selection]/field:flex-1 group-data-[variant=selection]/field:flex-col group-data-[variant=selection]/field:items-start group-data-[density=comfortable]/field:gap-1 group-data-[density=compact]/field:gap-0.5 has-data-checked:border-primary/30 has-data-checked:bg-primary/5 has-[>[data-slot=field]]:rounded-none has-[>[data-slot=field]]:border *:data-[slot=field]:p-2 dark:has-data-checked:border-primary/20 dark:has-data-checked:bg-primary/10 has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col",
        className,
      )}
      {...props}
    />
  );
};

const FieldTitle = ({ className, ...props }: React.ComponentProps<"div">) => {
  return (
    <div
      data-slot="field-label"
      className={cn(
        "flex w-fit items-center gap-2 text-xs/relaxed group-data-[disabled=true]/field:opacity-50",
        className,
      )}
      {...props}
    />
  );
};

const FieldDescription = ({
  className,
  ...props
}: React.ComponentProps<"p">) => {
  return (
    <p
      data-slot="field-description"
      className={cn(
        "text-left text-xs/relaxed leading-normal font-normal text-muted-foreground group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5",
        "last:mt-0 nth-last-2:-mt-1",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
        className,
      )}
      {...props}
    />
  );
};

const FieldSeparator = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode;
}) => {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        "relative -my-2 h-5 text-xs group-data-[variant=outline]/field-group:-mb-2",
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-muted-foreground"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  );
};

const FieldError = ({
  className,
  children,
  errors,
  ...props
}: React.ComponentProps<"div"> & {
  errors?: Array<{ message?: string } | undefined>;
}) => {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors?.length) {
      return null;
    }

    const uniqueErrors = [
      ...new Map(errors.map((error) => [error?.message, error])).values(),
    ];

    if (uniqueErrors?.length == 1) {
      return uniqueErrors[0]?.message;
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueErrors.map(
          (error) =>
            error?.message && <li key={error.message}>{error.message}</li>,
        )}
      </ul>
    );
  }, [children, errors]);

  if (!content) {
    return null;
  }

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn("text-xs font-normal text-destructive", className)}
      {...props}
    >
      {content}
    </div>
  );
};

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
};

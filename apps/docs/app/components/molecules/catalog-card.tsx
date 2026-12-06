import { useId, type ReactNode, type Ref } from "react";
import { Card } from "~/components/atoms/card";
import { Checkbox } from "~/components/atoms/checkbox";
import { Label } from "~/components/atoms/label";
import { cn } from "~/lib/utils";
import { InfoPopover } from "./info-popover";

/** Display a catalog's identity and registry address with caller-owned status and actions. */
export const CatalogCard = ({
  name,
  url,
  registryNote,
  selected = true,
  selection,
  children,
}: {
  name: string;
  url?: string | undefined;
  registryNote?: string | undefined;
  selected?: boolean;
  selection?: {
    checked: boolean;
    disabled?: boolean | undefined;
    onCheckedChange: (checked: boolean) => void;
    ref?: Ref<HTMLElement>;
  };
  children?: ReactNode;
}) => {
  const id = useId();

  return (
    <Card className="@container min-w-0" data-reveal-info>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 p-2.5 @max-[8rem]:gap-x-1 @max-[8rem]:px-1.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 flex-1 basis-24 items-center gap-1 @max-[8rem]:contents">
          <div className="flex min-w-0 items-center gap-1 @max-[8rem]:w-full">
            {selection ? (
              <>
                <Checkbox id={id} {...selection} />
                <Label
                  htmlFor={id}
                  className="min-h-11 min-w-0 wrap-anywhere lg:min-h-7"
                >
                  {name}
                </Label>
              </>
            ) : (
              <p
                className={cn(
                  "min-w-0 wrap-anywhere font-heading text-sm font-semibold",
                  !selected && "text-muted-foreground",
                )}
              >
                {name}
              </p>
            )}
          </div>
          {url && (
            <InfoPopover title={name} description="Registry JSON URL">
              <p className="wrap-anywhere font-mono text-xs">{url}</p>
              {registryNote && (
                <p className="text-muted-foreground">{registryNote}</p>
              )}
            </InfoPopover>
          )}
        </div>
        {children && (
          <div className="ms-auto flex min-w-0 max-w-full flex-wrap items-center gap-1">
            {children}
          </div>
        )}
      </div>
    </Card>
  );
};

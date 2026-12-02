import { Info } from "lucide-react";
import { Button } from "~/components/atoms/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/atoms/popover";

export const ModuleDetails = ({
  title,
  description,
  target,
  requirement,
}: {
  title: string;
  description: string;
  target?: string;
  requirement?: "required" | "optional";
}) => {
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-compact" />}
        openOnHover
        aria-label={`Details for ${title}`}
      >
        <Info aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        collisionPadding={8}
        className="w-64"
      >
        <PopoverHeader>
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        {target && (
          <p className="text-xs">
            <span className="capitalize">{requirement}</span> in{" "}
            <code className="break-all">{target}</code>
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
};

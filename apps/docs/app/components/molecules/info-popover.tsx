import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "~/components/atoms/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/atoms/popover";

/** Show contextual details. Use `data-reveal-info` on the containing row to reveal the trigger on hover and focus. */
export const InfoPopover = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) => (
  <Popover>
    <PopoverTrigger
      render={<Button variant="ghost" size="icon-compact" />}
      openOnHover
      data-info-trigger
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
        <PopoverTitle className="wrap-anywhere">{title}</PopoverTitle>
        <PopoverDescription>{description}</PopoverDescription>
      </PopoverHeader>
      {children}
    </PopoverContent>
  </Popover>
);

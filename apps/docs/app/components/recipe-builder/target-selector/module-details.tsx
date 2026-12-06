import { InfoPopover } from "~/components/molecules/info-popover";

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
}) => (
  <InfoPopover title={title} description={description}>
    {target && (
      <p className="text-xs">
        <span className="capitalize">{requirement}</span> in{" "}
        <code className="break-all">{target}</code>
      </p>
    )}
  </InfoPopover>
);

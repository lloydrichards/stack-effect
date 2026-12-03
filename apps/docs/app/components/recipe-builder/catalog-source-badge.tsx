import { Badge } from "~/components/atoms/badge";

export const CatalogSourceBadge = ({
  source,
}: {
  readonly source: string | undefined;
}) =>
  source === undefined ? null : (
    <Badge variant="outline">
      <code>{source}</code>
    </Badge>
  );

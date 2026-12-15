import { CatalogSourceBadge } from "~/components/recipe-builder/catalog-source-badge";
import preview from "../../../.storybook/preview";

/** Show the source beside a target or module when more than one catalog is active. */
const meta = preview.meta({
  title: "recipe-builder/CatalogSourceBadge",
  component: CatalogSourceBadge,
  tags: ["!autodocs"],
  args: { source: "official" },
});

export const Default = meta.story({});

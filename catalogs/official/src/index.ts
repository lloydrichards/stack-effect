import type { CatalogInput } from "@stack-effect/author/Define";
import { moduleGroups } from "./moduleRegistry";
import { targetGroup } from "./targetRegistry";

/** The official Stack Effect catalog, authored like any external catalog. */
export const officialCatalog: CatalogInput = {
  targets: [targetGroup],
  modules: moduleGroups,
};

/** Directory that official source and template paths are reported against. */
export const officialCatalogRoot = new URL("../", import.meta.url);

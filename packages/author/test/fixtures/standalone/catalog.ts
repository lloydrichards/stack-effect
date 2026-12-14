import type { CatalogInput } from "@stack-effect/author/Define";
import { acmeModules } from "./modules";
import { acmeTargets } from "./targets";

export const root = new URL("./", import.meta.url);

export const catalog: CatalogInput = {
  targets: [acmeTargets],
  modules: [acmeModules],
};

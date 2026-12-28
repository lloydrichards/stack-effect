import * as Catalog from "@stack-effect/author";
import { workspaceModules } from "./workspaceModules";

export { dependency } from "./inputs";

/** References for catalogs that extend Official. Each entry supplies its own document. */
export const Official = Catalog.external("official");

/** Attach guides and Effect API settings to the linked Official workspace. */
export const { workspaceGuide, workspaceEffectApis } = workspaceModules(
  Official.target("workspace"),
);

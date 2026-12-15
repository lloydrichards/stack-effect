import { workspaceGuide } from "@repo/catalog-official/linked";
import { labsGuides } from "@repo/catalog-official/workspace-guides";
import type * as Catalog from "@stack-effect/author";

export const labsGuideSection = (
  topic: keyof typeof labsGuides,
  sectionId: string,
  title: string,
  contents: Catalog.TemplateRef,
) => workspaceGuide(labsGuides[topic], sectionId, title, contents);

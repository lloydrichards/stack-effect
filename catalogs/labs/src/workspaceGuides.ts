import {
  labsGuides,
  workspaceGuide,
} from "@repo/catalog-official/workspace-guides";
import type { TemplateRef } from "@stack-effect/author/Template";

export const labsGuideSection = (
  topic: keyof typeof labsGuides,
  sectionId: string,
  title: string,
  contents: TemplateRef,
) => workspaceGuide(labsGuides[topic], sectionId, title, contents);

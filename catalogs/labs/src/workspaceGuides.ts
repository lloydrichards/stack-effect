import type { TemplateRef } from "@repo/authoring/Template";
import {
  labsGuides,
  workspaceGuide,
} from "@repo/catalog-official/workspace-guides";

export const labsGuideSection = (
  topic: keyof typeof labsGuides,
  sectionId: string,
  title: string,
  contents: TemplateRef,
) => workspaceGuide(labsGuides[topic], sectionId, title, contents);

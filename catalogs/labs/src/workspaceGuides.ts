import {
  labsGuides,
  workspaceGuide,
} from "@repo/catalog-official/workspace-guides";
import * as Catalog from "@stack-effect/author";

const Official = Catalog.external("official");

export const labsGuideSection = (
  topic: keyof typeof labsGuides,
  sectionId: string,
  title: string,
  contents: Catalog.TemplateRef,
) =>
  workspaceGuide(
    labsGuides[topic],
    sectionId,
    title,
    contents,
    Official.target("workspace"),
  );

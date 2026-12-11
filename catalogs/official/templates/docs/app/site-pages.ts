import { Record as Rec } from "effect";

type SitePage = { slug: string; title: string; file: string };

const defineSitePages = (pages: Record<string, SitePage>) => Rec.values(pages);

export const sitePages = defineSitePages({});

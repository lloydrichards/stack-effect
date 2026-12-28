import { Match } from "effect";
import { docPages, docSections } from "./lib/docs-manifest";

export type NavItem = {
  label: string;
  href: string;
};

type NavSection = {
  title: string;
  items: Array<NavItem>;
};

const catalogExplorerPath = "/explorer";

export const isCatalogExplorerPath = (pathname: string) =>
  pathname.replace(/\/+$/, "").toLowerCase() === catalogExplorerPath;

export const primaryNavigation: Array<NavItem & { shortLabel?: string }> = [
  { label: "Home", href: "/" },
  { label: "Builder", href: "/builder" },
  { label: "Explorer", href: catalogExplorerPath },
  { label: "Documentation", shortLabel: "Docs", href: "/docs" },
];

export const isBuilderPath = (pathname: string) =>
  pathname === "/builder" || pathname.startsWith("/builder/");

export const isPrimaryNavigationActive = (pathname: string, href: string) =>
  Match.value(href).pipe(
    Match.when("/", () => pathname === "/"),
    Match.when("/builder", () => isBuilderPath(pathname)),
    Match.when(catalogExplorerPath, () => isCatalogExplorerPath(pathname)),
    Match.orElse(
      () =>
        pathname !== "/" &&
        !isCatalogExplorerPath(pathname) &&
        !isBuilderPath(pathname),
    ),
  );

export const isAuthorDoc = (pathname: string) =>
  pathname === "/author" || pathname.startsWith("/author/");

export const navigationFor = (pathname: string): Array<NavSection> => {
  const author = isAuthorDoc(pathname);
  const pages = docPages.filter((page) => isAuthorDoc(page.route) === author);

  return docSections
    .map((title) => ({
      title,
      items: pages
        .filter((page) => page.group === title)
        .map((page) => ({
          label: page.navLabel ?? page.title,
          href: page.route,
        })),
    }))
    .filter((section) => section.items.length > 0);
};

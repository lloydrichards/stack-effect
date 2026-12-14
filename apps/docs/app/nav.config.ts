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

export const primaryNavigation: Array<NavItem> = [
  { label: "Home", href: "/" },
  { label: "Builder", href: "/builder" },
  { label: "Explorer", href: catalogExplorerPath },
  { label: "Documentation", href: "/getting-started" },
];

export const isBuilderPath = (pathname: string) =>
  pathname === "/builder" || pathname.startsWith("/builder/");

export const isPrimaryNavigationActive = (pathname: string, href: string) =>
  href === "/"
    ? pathname === "/"
    : href === "/builder"
      ? isBuilderPath(pathname)
      : href === catalogExplorerPath
        ? isCatalogExplorerPath(pathname)
        : pathname !== "/" &&
          !isCatalogExplorerPath(pathname) &&
          !isBuilderPath(pathname);

const navigation: Array<NavSection> = docSections.map((title) => ({
  title,
  items: docPages
    .filter((page) => page.group === title)
    .map((page) => ({ label: page.title, href: page.route })),
}));

export const isAuthorDoc = (pathname: string) =>
  pathname === "/author" || pathname.startsWith("/author/");

export const navigationFor = (pathname: string) =>
  navigation.filter((section) =>
    section.items.some(
      (item) => isAuthorDoc(item.href) === isAuthorDoc(pathname),
    ),
  );

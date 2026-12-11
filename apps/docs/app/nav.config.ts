export type NavItem = {
  label: string;
  href: string;
};

export type NavSection = {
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

export const navigation: Array<NavSection> = [
  {
    title: "Documentation",
    items: [
      { label: "Getting Started", href: "/getting-started" },
      { label: "How it works", href: "/how-it-works" },
      { label: "Catalog updates", href: "/catalog-registry" },
      { label: "Publish a catalog", href: "/publish-catalog-registry" },
      { label: "Deploy with Alchemy", href: "/alchemy" },
      { label: "Create a library", href: "/publish-library" },
      {
        label: "Use with coding agents",
        href: "/use-with-coding-agents",
      },
    ],
  },
  {
    title: "CLI Reference",
    items: [
      { label: "Overview", href: "/reference/cli" },
      { label: "Init", href: "/reference/cli/init" },
      { label: "Create", href: "/reference/cli/create" },
      { label: "Add", href: "/reference/cli/add" },
      { label: "Graph", href: "/reference/cli/graph" },
      { label: "Plan", href: "/reference/cli/plan" },
      { label: "Schema", href: "/reference/cli/schema" },
      { label: "Catalog", href: "/reference/cli/catalog" },
      { label: "Skill", href: "/reference/cli/skill" },
    ],
  },
];

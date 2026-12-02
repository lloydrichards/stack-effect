import { MDXProvider } from "@mdx-js/react";
import { useMemo } from "react";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useMatches,
} from "react-router";
import { TableOfContents } from "~/components/molecules/table-of-contents";
import { AppSidebar } from "~/components/organisms/app-sidebar";
import { DocFooter } from "~/components/organisms/doc-footer";
import { DocMarkdownActions } from "~/components/organisms/doc-markdown-actions";
import { proseComponents } from "~/components/prose-components";
import { GithubIcon } from "~/components/ui/icons";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "~/components/ui/navigation-menu";
import {
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "~/components/ui/sidebar";
import { ThemeToggle } from "~/components/ui/theme-toggle";
import { useActiveHeading } from "~/hooks/use-active-heading";
import {
  docMarkdownPath,
  findDocPage,
  normalizePath,
} from "~/lib/docs-manifest";
import type { TOCItem } from "~/lib/remark-toc-export";
import { cn } from "~/lib/utils";
import {
  isBuilderPath,
  isCatalogExplorerPath,
  isPrimaryNavigationActive,
  primaryNavigation,
} from "~/nav.config";
import type { Route } from "./+types/root";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&family=JetBrains+Mono:wght@400;500;700&display=swap",
  },
];

export const meta: Route.MetaFunction = () => [
  { title: "Stack Effect" },
  {
    name: "description",
    content: "Composable full-stack TypeScript scaffolding with Effect.",
  },
  { property: "og:title", content: "Stack Effect" },
  {
    property: "og:description",
    content: "Composable full-stack TypeScript scaffolding with Effect.",
  },
  {
    property: "og:url",
    content: "https://github.com/lloydrichards/stack-effect",
  },
];

const themeScript = `
(function() {
  var theme = localStorage.getItem('theme');
  if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.theme = 'dark';
  } else {
    document.documentElement.dataset.theme = 'light';
  }
})();
`;

const umamiWebsiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID;

export const Layout = ({ children }: { children: React.ReactNode }) => {
  const pathname = normalizePath(useLocation().pathname);
  const isLandingPage = pathname === "/";
  const isCanvas = isCatalogExplorerPath(pathname);
  const isBuilderPage = isBuilderPath(pathname);
  const docPage = findDocPage(pathname);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {umamiWebsiteId ? (
          <script
            defer
            src="https://umami.lloydrichards.dev/script.js"
            data-website-id={umamiWebsiteId}
          />
        ) : null}
        <Meta />
        <Links />
        <link rel="describedby" href="/llms.txt" />
        {docPage ? (
          <link
            rel="alternate"
            type="text/markdown"
            href={docMarkdownPath(docPage.route)}
          />
        ) : null}
      </head>
      <body>
        {isLandingPage || isBuilderPage || isCanvas ? (
          <div
            className={cn(
              "flex flex-col",
              isCanvas ? "h-dvh overflow-hidden" : "min-h-screen",
            )}
          >
            <LandingHeader />
            <main
              className={cn(
                "w-full min-w-0 flex-1 overflow-x-clip",
                isCanvas
                  ? "min-h-0 overflow-hidden"
                  : "px-5 py-8 sm:px-8 lg:px-12 lg:py-10",
              )}
            >
              {children}
            </main>
          </div>
        ) : (
          <SidebarProvider>
            <AppSidebar />
            <div className="flex-1 flex flex-col min-w-0">
              <SiteHeader />
              <main className="w-full flex-1 px-6 py-10 xl:pl-12">
                {children}
              </main>
            </div>
          </SidebarProvider>
        )}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
};

const pageToc = (matches: ReturnType<typeof useMatches>): TOCItem[] =>
  // React Router's useMatches handle is untyped.
  (matches.at(-1)?.handle as any)?.toc ?? [];

const DocumentOutlet = ({
  pathname,
  toc,
}: {
  pathname: string;
  toc: TOCItem[];
}) => {
  const isLandingPage = pathname === "/";
  const isBuilderPage = isBuilderPath(pathname);
  const isWidePage = isLandingPage || isBuilderPage;
  const showToc = !isWidePage && toc.length > 0;
  const headingIds = useMemo(
    () => (showToc ? toc.map(({ id }) => id) : []),
    [showToc, toc],
  );
  const activeId = useActiveHeading(headingIds);
  const docPage = findDocPage(pathname);
  const content = (
    <>
      {docPage ? (
        <div className={isLandingPage ? "mx-auto max-w-4xl" : undefined}>
          <DocMarkdownActions
            key={docPage.route}
            href={docMarkdownPath(docPage.route)}
          />
        </div>
      ) : null}
      <Outlet />
      {!isBuilderPage && <DocFooter />}
    </>
  );

  return (
    <MDXProvider components={proseComponents}>
      {showToc ? (
        <TableOfContents toc={toc} activeId={activeId}>
          {content}
        </TableOfContents>
      ) : (
        <div
          className={cn(
            "mx-auto w-full",
            isWidePage ? "max-w-[96rem]" : "max-w-[72ch]",
          )}
        >
          {content}
        </div>
      )}
    </MDXProvider>
  );
};

export default function App() {
  const pathname = normalizePath(useLocation().pathname);
  const matches = useMatches();
  if (isCatalogExplorerPath(pathname)) {
    return (
      <div className="h-full w-full">
        <Outlet />
      </div>
    );
  }
  return <DocumentOutlet pathname={pathname} toc={pageToc(matches)} />;
}

export const ErrorBoundary = ({ error }: Route.ErrorBoundaryProps) => {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
};

const SiteHeader = () => {
  const { state, isMobile } = useSidebar();
  const sidebarVisible = state === "expanded" && !isMobile;

  return (
    <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-border/50 bg-background/80 backdrop-blur-sm px-2 py-3 sm:gap-3 sm:px-6">
      <SidebarTrigger />
      {!sidebarVisible && (
        <Link
          to="/"
          className="hidden h-11 items-center font-heading text-base font-bold tracking-tight whitespace-nowrap min-[30rem]:flex lg:h-9"
        >
          Stack Effect
        </Link>
      )}
      <PrimaryNavigation className="ml-auto" />
      <a
        href="https://github.com/lloydrichards/stack-effect"
        target="_blank"
        rel="noopener noreferrer"
        className="hidden size-11 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:flex lg:size-9"
        aria-label="GitHub"
      >
        <GithubIcon className="size-5" />
      </a>
      <ThemeToggle />
    </header>
  );
};

const LandingHeader = () => {
  return (
    <header className="sticky top-0 z-10 shrink-0 border-b bg-background/90 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-[90rem] items-center gap-4 px-2 sm:px-8 lg:px-12">
        <Link
          to="/"
          className="hidden h-11 items-center font-heading text-base font-bold tracking-tight min-[30rem]:flex lg:h-9"
        >
          Stack Effect
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <PrimaryNavigation />
          <a
            href="https://github.com/lloydrichards/stack-effect"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden size-11 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground min-[26rem]:flex lg:size-9"
            aria-label="GitHub"
          >
            <GithubIcon className="size-5" />
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
};

const PrimaryNavigation = ({ className }: { className?: string }) => {
  const pathname = normalizePath(useLocation().pathname);

  return (
    <NavigationMenu className={className} aria-label="Primary">
      <NavigationMenuList>
        {primaryNavigation.map((item) => (
          <NavigationMenuItem key={item.href}>
            <NavigationMenuLink
              render={<Link to={item.href} />}
              size="header"
              data-active={
                isPrimaryNavigationActive(pathname, item.href) || undefined
              }
              aria-current={
                isPrimaryNavigationActive(pathname, item.href)
                  ? "page"
                  : undefined
              }
            >
              {item.label}
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
};

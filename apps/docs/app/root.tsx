import { MDXProvider } from "@mdx-js/react";
import { Schema } from "effect";
import { useMemo } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useMatches,
} from "react-router";
import { SidebarProvider } from "~/components/atoms/sidebar";
import { TableOfContents } from "~/components/molecules/table-of-contents";
import { AppSidebar } from "~/components/organisms/app-sidebar";
import { DocFooter } from "~/components/organisms/doc-footer";
import { DocMarkdownActions } from "~/components/organisms/doc-markdown-actions";
import {
  DocumentationHeader,
  SiteHeader,
} from "~/components/organisms/site-header";
import { proseComponents } from "~/components/prose-components";
import { useActiveHeading } from "~/hooks/use-active-heading";
import {
  docMarkdownPath,
  docsOrigin,
  findDocPage,
  normalizePath,
} from "~/lib/docs-manifest";
import type { TOCItem } from "~/lib/remark-toc-export";
import { cn } from "~/lib/utils";
import { isBuilderPath, isCatalogExplorerPath } from "~/nav.config";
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

export const meta: Route.MetaFunction = ({ location }) => {
  const page = findDocPage(location.pathname);

  const title =
    page && page.route !== "/"
      ? page.title + " · Stack Effect"
      : "Stack Effect";

  const description =
    page?.summary ??
    "Composable full-stack TypeScript scaffolding with Effect.";

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: docsOrigin + location.pathname },
  ];
};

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
            <SiteHeader />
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
              <DocumentationHeader />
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

const hasPageToc = Schema.is(
  Schema.Struct({
    toc: Schema.mutable(
      Schema.Array(
        Schema.Struct({
          id: Schema.String,
          value: Schema.String,
          depth: Schema.Finite,
        }),
      ),
    ),
  }),
);

const pageToc = (matches: ReturnType<typeof useMatches>): Array<TOCItem> => {
  const handle = matches.at(-1)?.handle;

  return hasPageToc(handle) ? handle.toc : [];
};

const DocumentOutlet = ({
  pathname,
  toc,
}: {
  pathname: string;
  toc: Array<TOCItem>;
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

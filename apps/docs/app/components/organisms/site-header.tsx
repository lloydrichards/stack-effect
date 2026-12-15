import { Link, useLocation } from "react-router";
import { GithubIcon } from "~/components/atoms/icons";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "~/components/atoms/navigation-menu";
import { SidebarTrigger, useSidebar } from "~/components/atoms/sidebar";
import { ThemeToggle } from "~/components/atoms/theme-toggle";
import { normalizePath } from "~/lib/docs-manifest";
import { cn } from "~/lib/utils";
import { isPrimaryNavigationActive, primaryNavigation } from "~/nav.config";

const Wordmark = () => (
  <Link
    to="/"
    className="hidden h-11 items-center font-heading text-base font-bold tracking-tight whitespace-nowrap @xl/header:flex lg:h-9"
  >
    Stack Effect
  </Link>
);

const HeaderUtilities = ({ className }: { className: string }) => (
  <>
    <a
      href="https://github.com/lloydrichards/stack-effect"
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "hidden size-11 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:size-9",
        className,
      )}
      aria-label="GitHub"
    >
      <GithubIcon className="size-5" />
    </a>
    <ThemeToggle />
  </>
);

const PrimaryNavigation = () => {
  const pathname = normalizePath(useLocation().pathname);

  return (
    <NavigationMenu
      className="ml-auto min-w-0 @max-xl/header:max-w-none"
      aria-label="Primary"
    >
      <NavigationMenuList className="flex-wrap @max-xl/header:justify-evenly">
        {primaryNavigation.map((item) => (
          <NavigationMenuItem key={item.href}>
            <NavigationMenuLink
              render={<Link to={item.href} />}
              size="header"
              active={isPrimaryNavigationActive(pathname, item.href)}
            >
              {item.shortLabel ? (
                <>
                  <span className="@sm/header:hidden">{item.shortLabel}</span>
                  <span className="hidden @sm/header:inline">{item.label}</span>
                </>
              ) : (
                item.label
              )}
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
};

/** Primary navigation for Home, Builder, and Explorer. */
export const SiteHeader = () => (
  <header className="sticky top-0 z-10 shrink-0 border-b bg-background/90 backdrop-blur-sm">
    <div className="@container/header mx-auto flex min-h-14 w-full max-w-[90rem] items-center gap-1 px-2 sm:px-8 lg:px-12">
      <Wordmark />
      <PrimaryNavigation />
      <HeaderUtilities className="min-[26rem]:flex" />
    </div>
  </header>
);

/** Documentation navigation with a trigger for the page sidebar. */
export const DocumentationHeader = () => {
  const { state, isMobile } = useSidebar();
  const sidebarVisible = state === "expanded" && !isMobile;

  return (
    <header className="@container/header sticky top-0 z-10 flex items-center gap-1 border-b border-border/50 bg-background/80 px-2 py-1.5 backdrop-blur-sm sm:gap-3 sm:px-6 sm:py-3">
      <SidebarTrigger />
      {!sidebarVisible && <Wordmark />}
      <PrimaryNavigation />
      <HeaderUtilities className="sm:flex" />
    </header>
  );
};

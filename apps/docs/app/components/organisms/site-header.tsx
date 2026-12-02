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

const Wordmark = ({ className }: { className?: string }) => (
  <Link
    to="/"
    className={cn(
      "hidden h-11 items-center font-heading text-base font-bold tracking-tight min-[30rem]:flex lg:h-9",
      className,
    )}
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
              active={isPrimaryNavigationActive(pathname, item.href)}
            >
              {item.label}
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
    <div className="mx-auto flex h-14 w-full max-w-[90rem] items-center gap-4 px-2 sm:px-8 lg:px-12">
      <Wordmark />
      <div className="ml-auto flex items-center gap-1">
        <PrimaryNavigation />
        <HeaderUtilities className="min-[26rem]:flex" />
      </div>
    </div>
  </header>
);

/** Documentation navigation with a trigger for the page sidebar. */
export const DocumentationHeader = () => {
  const { state, isMobile } = useSidebar();
  const sidebarVisible = state === "expanded" && !isMobile;

  return (
    <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-border/50 bg-background/80 px-2 py-3 backdrop-blur-sm max-[360px]:gap-0 max-[360px]:px-0 sm:gap-3 sm:px-6">
      <SidebarTrigger />
      {!sidebarVisible && <Wordmark className="whitespace-nowrap" />}
      <PrimaryNavigation className="ml-auto" />
      <HeaderUtilities className="sm:flex" />
    </header>
  );
};

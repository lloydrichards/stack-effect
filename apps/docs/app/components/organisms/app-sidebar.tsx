import { Folder, Layers, Package } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { GithubIcon } from "~/components/atoms/icons";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "~/components/atoms/sidebar";
import { normalizePath } from "~/lib/docs-manifest";
import { isAuthorDoc, navigationFor } from "~/nav.config";

export const AppSidebar = () => {
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const pathname = normalizePath(location.pathname);
  const author = isAuthorDoc(pathname);
  const hash = location.hash;
  const renderedPathname = useRef(pathname);
  const renderedHash = useRef(hash);

  // On a phone the drawer covers the article, so following one of its links
  // has to dismiss it; the menu button reopens it on demand.
  // Also close on same-article navigation (hash change) which doesn't change pathname.
  useEffect(() => {
    if (renderedPathname.current === pathname && renderedHash.current === hash)
      return;
    renderedPathname.current = pathname;
    renderedHash.current = hash;

    if (isMobile) setOpenMobile(false);
  }, [isMobile, pathname, hash, setOpenMobile]);

  return (
    <Sidebar>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/" />}>
              <span className="font-heading text-base font-bold tracking-tight">
                Stack Effect
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <nav
          aria-label="Documentation audience"
          className="grid grid-cols-[auto_1fr] gap-1 rounded-lg border border-sidebar-border bg-muted/50 p-1"
        >
          <SidebarMenuButton
            render={
              <Link
                to="/docs"
                aria-current={!author ? "location" : undefined}
              />
            }
            className="justify-center"
            isActive={!author}
          >
            <Folder aria-hidden="true" />
            Projects
          </SidebarMenuButton>
          <SidebarMenuButton
            render={
              <Link
                to="/author"
                aria-current={author ? "location" : undefined}
              />
            }
            className="justify-center"
            isActive={author}
          >
            <Layers aria-hidden="true" />
            Catalog authors
          </SidebarMenuButton>
        </nav>
      </SidebarHeader>

      <SidebarContent>
        {navigationFor(pathname).map((section) => (
          <SidebarGroup key={section.title} className="last:mt-auto">
            <SidebarGroupLabel>{section.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={
                        <Link
                          to={item.href}
                          aria-current={
                            pathname === item.href ? "page" : undefined
                          }
                        />
                      }
                      isActive={pathname === item.href}
                    >
                      {item.label}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center justify-between py-2">
          <a
            href="https://lloydrichards.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            lloydrichards.dev
          </a>
          <div className="flex items-center gap-3">
            <a
              href="https://github.com/lloydrichards/stack-effect"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
              title="GitHub"
            >
              <GithubIcon className="size-4" />
            </a>
            <a
              href="https://www.npmjs.com/package/stack-effect"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
              title="npm"
            >
              <Package className="size-4" />
            </a>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
};

import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import type { TOCItem } from "~/lib/remark-toc-export";

type TableOfContentsProps = {
  toc: Array<TOCItem>;
  activeId: string;
  children: ReactNode;
};

export const TableOfContents = ({
  toc,
  activeId,
  children,
}: TableOfContentsProps) => {
  if (toc.length === 0) return children;

  return (
    <div className="@container/toc">
      <div className="grid @toc-rail/toc:grid-cols-[minmax(0,1fr)_auto] @toc-rail/toc:gap-8">
        <div className="mx-auto w-full min-w-0 max-w-[72ch]">
          <MobileTOC toc={toc} activeId={activeId} />
          {children}
        </div>
        <nav
          aria-label="On this page"
          className="sticky top-16 hidden max-h-[calc(100vh-4rem)] w-48 self-start overflow-y-auto scrollbar-none @toc-rail/toc:block"
        >
          <p className="mb-3 font-heading text-xs font-medium uppercase tracking-wider text-muted-foreground">
            On this page
          </p>
          <TOCList toc={toc} activeId={activeId} />
        </nav>
      </div>
    </div>
  );
};

const MobileTOC = ({
  toc,
  activeId,
}: {
  toc: Array<TOCItem>;
  activeId: string;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <nav
      aria-label="On this page"
      className="mb-6 rounded-md border px-4 py-2 @toc-rail/toc:hidden"
    >
      <Collapsible.Root
        data-slot="collapsible"
        open={open}
        onOpenChange={setOpen}
      >
        <Collapsible.Trigger
          data-slot="collapsible-trigger"
          className="group flex w-full items-center justify-between text-sm font-semibold"
        >
          On this page
          <ChevronRight className="size-4 transition-transform group-data-panel-open:rotate-90" />
        </Collapsible.Trigger>
        <Collapsible.Panel data-slot="collapsible-content">
          <div className="pt-2">
            <TOCList
              toc={toc}
              activeId={activeId}
              onNavigate={() => flushSync(() => setOpen(false))}
            />
          </div>
        </Collapsible.Panel>
      </Collapsible.Root>
    </nav>
  );
};

type TOCNode = {
  item: TOCItem;
  children: Array<TOCNode>;
};

/** Convert flat TOC array into a nested tree */
const buildTree = (items: Array<TOCItem>): Array<TOCNode> => {
  const root: Array<TOCNode> = [];
  const stack: Array<TOCNode> = [];

  for (const item of items) {
    const node: TOCNode = { item, children: [] };

    // Pop stack until we find a parent with lower depth
    while (
      stack.length > 0 &&
      (stack[stack.length - 1]?.item.depth ?? 0) >= item.depth
    ) {
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1]?.children.push(node);
    }

    stack.push(node);
  }

  return root;
};

const TOCList = ({
  toc,
  activeId,
  onNavigate,
}: {
  toc: Array<TOCItem>;
  activeId: string;
  onNavigate?: () => void;
}) => {
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
      e.preventDefault();
      // Close the inline panel before measuring the heading's scroll position.
      onNavigate?.();
      const el = document.getElementById(id);

      if (el) {
        if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "start", behavior: "smooth" });
        history.replaceState(history.state, "", `#${id}`);
      }
    },
    [onNavigate],
  );

  const tree = useMemo(() => buildTree(toc), [toc]);

  return (
    <ul className="text-sm">
      {tree.map((node) => (
        <TOCNodeItem
          key={node.item.id}
          node={node}
          activeId={activeId}
          onClickLink={handleClick}
        />
      ))}
    </ul>
  );
};

const TOCNodeItem = ({
  node,
  activeId,
  onClickLink,
}: {
  node: TOCNode;
  activeId: string;
  onClickLink: (e: React.MouseEvent<HTMLAnchorElement>, id: string) => void;
}) => {
  const { item, children } = node;
  const isActive = item.id === activeId;

  return (
    <li>
      <a
        href={`#${item.id}`}
        aria-current={isActive ? "location" : undefined}
        onClick={(e) => onClickLink(e, item.id)}
        className="block py-1 text-muted-foreground transition-colors duration-150 hover:text-foreground aria-[current=location]:font-medium aria-[current=location]:text-primary aria-[current=location]:hover:text-foreground"
      >
        {item.value}
      </a>
      {children.length > 0 && (
        <ul className="ml-3 border-l border-border pl-3 space-y-0.5">
          {children.map((child) => (
            <TOCNodeItem
              key={child.item.id}
              node={child}
              activeId={activeId}
              onClickLink={onClickLink}
            />
          ))}
        </ul>
      )}
    </li>
  );
};

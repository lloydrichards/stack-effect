"use client";

/** Recursive tree and list parts with optional connector lines. */

import { Collapsible } from "@base-ui/react/collapsible";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { Predicate } from "effect";
import { ChevronRight } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "~/components/atoms/button";
import { cn } from "~/lib/utils";

type TreeContextValue = {
  expanded: ReadonlyArray<string>;
  focused: string | undefined;
  value: string | undefined;
  select: (value: string) => void;
  toggle: (value: string) => void;
};

type TreeItemState = {
  activation?: "disclose" | undefined;
  value?: string | undefined;
  labelId: string;
  groupId: string;
  focusKey: string;
  open: boolean;
  depth: number;
};

type SelectionPath = {
  value: string;
  ancestors: ReadonlyArray<string>;
};

const TreeContext = createContext<TreeContextValue | undefined>(undefined);
const TreeItemContext = createContext<TreeItemState | undefined>(undefined);
const treeRowSelector = '[data-slot="tree-row"][role="treeitem"]';
const disabledRowSelector = ':disabled, [aria-disabled="true"]';
const focusableRowSelector = `${treeRowSelector}:not(${disabledRowSelector})`;
const emptyExpanded: ReadonlyArray<string> = [];

const valueFocusKey = (value: string | undefined) =>
  value === undefined ? undefined : `value:${value}`;

const isVisible = (row: HTMLElement) =>
  row.getClientRects().length > 0 &&
  getComputedStyle(row).visibility === "visible";

const focusableRows = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>(focusableRowSelector)).filter(
    isVisible,
  );

const parentRow = (row: HTMLElement) =>
  row
    .closest('[data-slot="tree-group"]')
    ?.parentElement?.querySelector<HTMLElement>(`:scope > ${treeRowSelector}`);

const ancestorRows = (row: HTMLElement) => {
  const rows: Array<HTMLElement> = [];

  for (let parent = parentRow(row); parent; parent = parentRow(parent)) {
    rows.push(parent);
  }

  return rows;
};

const updateCollapsedPath = (
  root: HTMLElement,
  value: string | undefined,
  previous: SelectionPath | undefined,
) => {
  const shownRow = `${treeRowSelector}:not(:scope [hidden], :scope [hidden] *)`;
  const previousEnd = root.querySelector(`${treeRowSelector}[data-path-end]`);

  const selected = root.querySelector<HTMLElement>(
    `${shownRow}[aria-selected="true"]`,
  );

  if (value !== undefined && selected) {
    previousEnd?.removeAttribute("data-path-end");

    return {
      value,
      ancestors: ancestorRows(selected)
        .map((row) => row.dataset["value"])
        .filter((value) => value !== undefined),
    };
  }

  // Closed groups unmount their rows. The remembered values survive reopening an outer folder.
  const path = previous?.value === value ? previous : undefined;

  const end = path
    ? Array.from(
        root.querySelectorAll<HTMLElement>(
          `${shownRow}[aria-expanded="false"]`,
        ),
      ).find((row) =>
        path.ancestors.some((value) => value === row.dataset["value"]),
      )
    : undefined;

  if (end !== previousEnd) {
    previousEnd?.removeAttribute("data-path-end");
    end?.setAttribute("data-path-end", "");
  }

  return path;
};

const onTreeKeyDown = (
  event: KeyboardEvent<HTMLUListElement>,
  toggle: TreeContextValue["toggle"],
) => {
  const row = event.target;

  if (
    event.defaultPrevented ||
    !(row instanceof HTMLElement) ||
    !row.matches(focusableRowSelector)
  )
    return;

  const rows = focusableRows(event.currentTarget);
  const index = rows.indexOf(row);

  if (index === -1) return;

  const expanded = row.getAttribute("aria-expanded");

  const focus = (target: HTMLElement | null | undefined) => {
    event.preventDefault();
    target?.focus();
  };

  const toggleDisclosure = () => {
    const value = row.dataset["value"];

    if (value === undefined) return;

    event.preventDefault();
    toggle(value);
  };

  switch (event.key) {
    case "ArrowDown":
      return focus(rows[index + 1]);
    case "ArrowUp":
      return focus(rows[index - 1]);
    case "Home":
      return focus(rows[0]);
    case "End":
      return focus(rows.at(-1));
    case "ArrowRight": {
      if (expanded === "true") {
        const group = row.nextElementSibling;

        return focus(rows.find((candidate) => group?.contains(candidate)));
      }

      if (expanded === "false") toggleDisclosure();

      return;
    }

    case "ArrowLeft": {
      if (expanded === "true") return toggleDisclosure();

      return focus(ancestorRows(row).find((parent) => rows.includes(parent)));
    }
  }
};

type TreeStateProps = {
  expanded?: ReadonlyArray<string>;
  defaultExpanded?: ReadonlyArray<string>;
  onExpandedChange?: (expanded: ReadonlyArray<string>) => void;
  /** Pass undefined explicitly to clear a controlled selection. */
  value?: string | undefined;
  defaultValue?: string | undefined;
  onValueChange?: (value: string) => void;
};

const treeVariants = cva(
  [
    "group/tree list-none [--tree-row-inset:--spacing(2)] [--tree-guide-content:none]",
    "[--tree-guide-width:1px] [--tree-guide-style:solid] [--tree-guide-color:var(--border)]",
    "[--tree-path-width:1px] [--tree-path-style:var(--tree-guide-style)] [--tree-path-color:var(--primary)]",
    "[--tree-guide-stroke:var(--tree-guide-width)_var(--tree-guide-style)_var(--tree-guide-color)]",
    "[--tree-path-stroke:var(--tree-path-width)_var(--tree-path-style)_var(--tree-path-color)]",
  ],
  {
    variants: {
      indented: {
        true: [
          "isolate [--tree-root-indent:var(--tree-indent)] [--tree-anchor-size:--spacing(4)]",
          "[--tree-disclosure-size:--spacing(6)] any-pointer-coarse:[--tree-disclosure-size:--spacing(11)]",
          "[--tree-anchor:calc(var(--tree-guide-inset,var(--tree-row-inset))_+_var(--tree-anchor-size)_/_2)]",
        ],
        false: null,
      },
      guides: { true: "data-indented:[--tree-guide-content:'']", false: null },
    },
  },
);

type TreeVariants = VariantProps<typeof treeVariants>;

type TreeProps = Omit<ComponentProps<"ul">, "value" | "defaultValue"> & {
  /** Pixels per level. Defaults to 16. Use 0 for caller-managed spacing. */
  indentation?: number | undefined;
  /** Paints the connectors in an indented tree. Defaults to true. */
  guides?: NonNullable<TreeVariants["guides"]>;
} & (
    | ({ mode: "tree"; highlightPath?: boolean | undefined } & TreeStateProps)
    | ({
        mode: "list";
        highlightPath?: never;
      } & { [Key in keyof TreeStateProps]?: never })
  );

/** Owns disclosure, selection and roving focus in tree mode. List mode keeps native tab order. */
export const Tree = ({ style, ...treeProps }: TreeProps) => {
  const {
    mode,
    indentation = 16,
    guides = true,
    highlightPath,
    expanded: controlledExpanded,
    defaultExpanded = emptyExpanded,
    onExpandedChange,
    value: controlledValue,
    defaultValue,
    onValueChange,
    ref,
    className,
    onFocus,
    onKeyDown,
    ...props
  } = treeProps;

  const rootRef = useRef<HTMLUListElement>(null);
  const focusPath = useRef<ReadonlyArray<HTMLElement>>([]);
  const selectionPath = useRef<SelectionPath>(undefined);
  const [uncontrolledExpanded, setExpanded] = useState(defaultExpanded);

  const [uncontrolledValue, setValue] = useState(defaultValue);

  const expanded = controlledExpanded ?? uncontrolledExpanded;
  const selectionControlled = "value" in treeProps;
  const value = selectionControlled ? controlledValue : uncontrolledValue;
  const [focused, setFocused] = useState(() => valueFocusKey(value));

  useEffect(() => {
    if (value !== undefined) setFocused(valueFocusKey(value));
  }, [value]);

  // oxlint-disable-next-line react/exhaustive-deps -- Check visibility after each commit, including when an ancestor group unmounts.
  useLayoutEffect(() => {
    const root = rootRef.current;

    if (mode !== "tree" || !root) return;

    if (highlightPath || selectionPath.current)
      selectionPath.current = updateCollapsedPath(
        root,
        highlightPath ? value : undefined,
        selectionPath.current,
      );

    const tabStop = root.querySelector<HTMLElement>(
      `${focusableRowSelector}[tabindex="0"]`,
    );

    if (tabStop && isVisible(tabStop)) return;

    const visibleRows = focusableRows(root);
    const treeHidden = visibleRows.length === 0 && !isVisible(root);

    // A collapsed panel can reveal the tree without another render.
    const rows = treeHidden
      ? Array.from(
          root.querySelectorAll<HTMLElement>(
            `${focusableRowSelector}:not(:scope [hidden], :scope [hidden] *)`,
          ),
        )
      : visibleRows;

    if (tabStop && rows.includes(tabStop)) return;

    const [previous, ...parents] = focusPath.current;

    const fallback =
      parents.find((row) => rows.includes(row)) ??
      rows.find((row) => row.getAttribute("aria-selected") === "true") ??
      rows[0];

    setFocused(fallback?.dataset["focusKey"]);

    if (
      !treeHidden &&
      previous &&
      !rows.includes(previous) &&
      root.ownerDocument.activeElement === root.ownerDocument.body
    ) {
      fallback?.focus();
    }
  });

  const handleFocus = (event: FocusEvent<HTMLUListElement>) => {
    onFocus?.(event);
    const row = event.target;

    if (!row.matches(focusableRowSelector)) return;

    focusPath.current = [row, ...ancestorRows(row)];
    setFocused(row.dataset["focusKey"]);
  };

  const tree = useMemo<TreeContextValue | undefined>(
    () =>
      mode === "tree"
        ? {
            expanded,
            focused,
            value,
            select: (path: string) => {
              if (!selectionControlled) setValue(path);
              onValueChange?.(path);
            },
            toggle: (path: string) => {
              const next = expanded.includes(path)
                ? expanded.filter((entry) => entry !== path)
                : [...expanded, path];

              if (controlledExpanded === undefined) setExpanded(next);
              onExpandedChange?.(next);
            },
          }
        : undefined,
    [
      controlledExpanded,
      expanded,
      focused,
      mode,
      onExpandedChange,
      onValueChange,
      selectionControlled,
      value,
    ],
  );

  const indented = Number.isFinite(indentation) && indentation > 0;

  const treeStyle = {
    ...style,
    "--tree-indent": indented ? `${indentation}px` : undefined,
  };

  const element = useRender({
    defaultTagName: "ul",
    ref: [rootRef, ref ?? null],
    props: {
      "data-slot": "tree",
      ...props,
      role: mode,
      "data-indented": indented ? "" : undefined,
      "data-highlight-path": tree && highlightPath ? "" : undefined,
      style: treeStyle,
      className: cn(treeVariants({ indented, guides }), className),
      onFocus: tree ? handleFocus : onFocus,
      onKeyDown: tree
        ? (event: KeyboardEvent<HTMLUListElement>) => {
            onKeyDown?.(event);
            onTreeKeyDown(event, tree.toggle);
          }
        : onKeyDown,
    },
  });

  return <TreeContext value={tree}>{element}</TreeContext>;
};

const treeItemVariants = cva(
  [
    "group-data-indented/tree:relative group-data-indented/tree:[&:not([hidden])]:grid group-data-indented/tree:grid-cols-1 group-data-indented/tree:grid-rows-[auto]",
    "before:pointer-events-none before:absolute before:[inset-block:0] before:start-(--tree-anchor) before:z-10 before:content-none",
    "before:[border-inline-start:var(--tree-guide-stroke)]",
    // Keep the rail continuous through rows that omit a branch.
    "has-[~[data-slot=tree-item]:not([hidden],[data-root])>[data-slot=tree-branch]]:before:content-(--tree-guide-content)",
    // A fork paints the lower half of its row, so the rail resumes after that row.
    "has-[>[data-slot=tree-branch][data-variant=fork]]:before:[grid-row-start:2]",
    "group-data-highlight-path/tree:has-[~[data-slot=tree-item]_[data-slot=tree-row]:is([aria-selected=true],[data-path-end]):not([hidden],[hidden]_*)]:before:[border-inline-start:var(--tree-path-stroke)]",
    // Highlight the incoming branch and its node without styling their children.
    "group-data-highlight-path/tree:has-[[data-slot=tree-row]:is([aria-selected=true],[data-path-end]):not([hidden],[hidden]_*)]:[&>:is([data-slot=tree-branch],[data-slot=tree-row])]:[--tree-incoming-stroke:var(--tree-path-stroke)]",
    "group-data-highlight-path/tree:[&:has([data-slot=tree-row]:is([aria-selected=true],[data-path-end]):not([hidden],[hidden]_*))>[data-slot=tree-branch]]:before:z-11",
    // Carry the highlight to the midpoint of a selected row on a rail with no branch of its own.
    "after:pointer-events-none after:absolute after:[grid-area:1/1/2/2] after:[inset-block:0_50%] after:start-[calc(var(--tree-anchor)_-_var(--tree-indent))] after:z-11 after:content-none",
    "after:[border-inline-start:var(--tree-path-stroke)]",
    "group-data-highlight-path/tree:not-data-root:not-has-[>[data-slot=tree-branch]]:has-[>[data-slot=tree-row]:is([aria-selected=true],[data-path-end]):not([hidden])]:has-[~[data-slot=tree-item]:not([hidden],[data-root])>[data-slot=tree-branch]]:after:content-(--tree-guide-content)",
  ],
  {
    variants: {
      nested: {
        false:
          "group-data-indented/tree:ps-[var(--tree-root-padding,var(--tree-root-indent))]",
        true: "group-data-indented/tree:ps-(--tree-indent)",
      },
      root: {
        true: "[--tree-root-indent:0px] [&>[data-slot=tree-branch]]:hidden",
        false: null,
      },
    },
  },
);

/** Groups a row and its descendants. In tree mode, valued items select by default. */
export const TreeItem = ({
  activation,
  root,
  value,
  className,
  style,
  ...props
}: ComponentProps<"li"> &
  Pick<TreeItemState, "activation" | "value"> & {
    /** Skips the incoming guide gutter on a top-level root item. */
    root?: NonNullable<VariantProps<typeof treeItemVariants>["root"]>;
  }) => {
  const tree = useContext(TreeContext);
  const parent = useContext(TreeItemContext);
  const id = useId();
  const open = value !== undefined && tree?.expanded.includes(value) === true;
  const depth = parent ? parent.depth + 1 : 0;
  const isRoot = depth === 0 && root === true;

  const state = useMemo<TreeItemState>(
    () => ({
      activation,
      value,
      labelId: `${id}-label`,
      groupId: `${id}-group`,
      focusKey: valueFocusKey(value) ?? id,
      open,
      depth,
    }),
    [activation, depth, id, open, value],
  );

  const itemStyle = { ...style, "--tree-depth": depth };

  return (
    <TreeItemContext value={state}>
      <li
        {...props}
        data-slot="tree-item"
        data-root={isRoot ? "" : undefined}
        role={tree ? "none" : undefined}
        style={itemStyle}
        className={cn(
          treeItemVariants({ nested: depth > 0, root: isRoot }),
          className,
        )}
      />
    </TreeItemContext>
  );
};

const treeBranchVariants = cva(
  [
    // The first grid track follows the row height, including wrapped labels.
    "pointer-events-none group-data-indented/tree:absolute group-data-indented/tree:[grid-area:1/1/2/2]",
    "[inset-block:0] start-[calc(var(--tree-anchor)_-_var(--tree-indent))]",
    "[inline-size:max(0px,calc(var(--tree-indent)_-_var(--tree-anchor-size)_/_2_-_var(--tree-elbow-gap,0px)))]",
    "[--tree-branch-stroke:var(--tree-incoming-stroke,var(--tree-guide-stroke))]",
    "before:absolute before:[inset-inline:0] before:[inset-block:0_50%] before:content-[var(--tree-guide-content,none)]",
    "before:[border-inline-start:var(--tree-branch-stroke)] before:[border-block-end:var(--tree-elbow,none)]",
    "has-[+[data-slot=tree-row]>[data-slot=tree-node-icon]:first-child]:[--tree-elbow:var(--tree-branch-stroke)]",
    "has-[+[data-slot=tree-row]>[data-slot=tree-node-icon]:first-child]:[--tree-elbow-gap:0px]",
  ],
  {
    variants: {
      variant: {
        elbow: "[--tree-elbow:var(--tree-branch-stroke)]",
        fork: [
          "[--tree-elbow:var(--tree-branch-stroke)]",
          "after:absolute after:[inset-block:50%_0] after:start-0 after:content-[var(--tree-guide-content,none)]",
          "after:[border-inline-start:var(--tree-guide-stroke)]",
        ],
        line: null,
        circle: [
          "after:absolute after:[inset-block-start:50%] after:start-[-3px] after:z-11 after:size-[7px]",
          "after:-translate-y-1/2 after:rounded-[50%] after:bg-background after:content-[var(--tree-guide-content,none)]",
          "after:[border:var(--tree-branch-stroke)]",
        ],
      },
    },
  },
);

/** Marks a row on its guide rail. Place it before TreeRow in an indented TreeItem. */
export const TreeBranch = ({
  className,
  style,
  variant = "elbow",
}: Pick<ComponentProps<"span">, "className" | "style"> & {
  variant?: Exclude<VariantProps<typeof treeBranchVariants>["variant"], null>;
}) => (
  <span
    data-slot="tree-branch"
    data-variant={variant}
    aria-hidden="true"
    className={cn(treeBranchVariants({ variant }), className)}
    style={style}
  />
);

/** Continues the guides through a row. Place it first in the TreeRow. */
export const TreeNodeIcon = ({
  className,
  style,
}: Pick<ComponentProps<"span">, "className" | "style">) => (
  <span
    data-slot="tree-node-icon"
    aria-hidden="true"
    className={cn(
      "pointer-events-none relative size-[var(--tree-anchor-size,1rem)] shrink-0",
      "before:absolute before:[inset-inline:0] before:[inset-block:0_50%] before:content-[var(--tree-guide-content,none)]",
      "before:[border-block-end:var(--tree-incoming-stroke,var(--tree-guide-stroke))]",
      "after:absolute after:start-1/2 after:[inset-block:calc(50%_-_1px)_0] after:content-none first:after:content-[var(--tree-row-stem,none)]",
      "after:[border-inline-start:var(--tree-outgoing-stroke,var(--tree-guide-stroke))]",
      className,
    )}
    style={style}
  />
);

const treeRowVariants = cva(
  [
    "group/tree-row relative flex min-h-8 w-full min-w-0 items-center justify-start gap-2 border-0 px-(--tree-row-padding) py-1 text-start [&>svg]:shrink-0 [--tree-row-padding:var(--tree-row-inset)]",
    "group-data-indented/tree:[grid-area:1/1] group-data-indented/tree:ms-(--tree-row-offset) group-data-indented/tree:[inline-size:calc(100%_-_var(--tree-row-offset))]",
    "[--tree-leading-size:var(--tree-anchor-size)] has-[>[data-slot=tree-disclosure]:first-child]:[--tree-leading-size:var(--tree-disclosure-size)]",
    "[--tree-row-anchor:calc(var(--tree-row-padding)_+_var(--tree-leading-size)_/_2)] [--tree-row-offset:calc(var(--tree-anchor)_-_var(--tree-row-anchor))]",
    // A visible child branch starts the next rail at the parent's lead icon.
    "has-[+[data-slot=tree-group]:not([hidden])>[data-slot=tree-item]:not([hidden])>[data-slot=tree-branch]]:[--tree-row-stem:var(--tree-stem-content,var(--tree-guide-content))]",
    "group-data-highlight-path/tree:has-[+[data-slot=tree-group]_[data-slot=tree-row]:is([aria-selected=true],[data-path-end]):not([hidden],[hidden]_*)]:[--tree-outgoing-stroke:var(--tree-path-stroke)]",
    "after:pointer-events-none after:absolute after:start-(--tree-row-anchor) after:content-[var(--tree-row-stem,none)]",
    "after:[inset-block:calc(50%_+_var(--tree-anchor-size)_/_2)_var(--tree-stem-end,0px)]",
    "after:[border-inline-start:var(--tree-outgoing-stroke,var(--tree-guide-stroke))]",
    // Keep buttons above the expanded checkbox hit area where the two overlap.
    "[&:has(>[data-slot=checkbox])>button:not([data-slot=checkbox])]:z-1",
    "aria-selected:bg-accent aria-selected:hover:bg-accent dark:aria-selected:hover:bg-accent",
  ],
  {
    variants: {
      mode: {
        tree: "gap-1.5 aria-expanded:bg-transparent hover:bg-transparent dark:hover:bg-transparent",
        list: null,
      },
      size: {
        default: null,
        sm: "gap-x-1 py-0 text-sm/5 [--tree-row-padding:0px]",
      },
    },
    defaultVariants: { size: "default" },
  },
);

/** Lays out row contents and applies the item's activation to a tree-mode button. */
export const TreeRow = ({
  render,
  className,
  children,
  size,
  ...props
}: Omit<useRender.ComponentProps<"div">, "children"> & {
  children?: ReactNode | ((state: { open: boolean }) => ReactNode);
  size?: Exclude<VariantProps<typeof treeRowVariants>["size"], null>;
}) => {
  const tree = useContext(TreeContext);
  const mode = tree ? "tree" : "list";
  const item = useContext(TreeItemContext);
  const value = item?.value;
  const open = item?.open === true;
  const disclose = item?.activation === "disclose";

  const selected =
    tree && value !== undefined && !disclose ? tree.value === value : undefined;

  const keyboardProps = tree
    ? {
        role: "treeitem",
        type: "button",
        tabIndex: item && tree.focused === item.focusKey ? 0 : -1,
        "data-focus-key": item?.focusKey,
        "aria-labelledby": disclose ? item.labelId : undefined,
        "aria-expanded": disclose ? open : undefined,
        "aria-owns": disclose && open ? item.groupId : undefined,
        "aria-selected": selected,
        "aria-current": selected ? true : undefined,
        onClick: (event: MouseEvent) => {
          if (event.defaultPrevented) return;

          if (event.currentTarget.matches(disabledRowSelector)) {
            event.preventDefault();

            return;
          }

          if (value === undefined) return;

          if (
            event.currentTarget.matches("a[href]") &&
            (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          )
            return;

          if (disclose) tree.toggle(value);
          else tree.select(value);
        },
      }
    : undefined;

  const rowProps = {
    ...keyboardProps,
    "data-slot": "tree-row",
    "data-value": value,
    children: Predicate.isFunction(children) ? children({ open }) : children,
    className: cn(treeRowVariants({ mode, size }), className),
  };

  return useRender({
    defaultTagName: tree ? "button" : "div",
    render,
    state: { open: disclose && open },
    props: mergeProps<"div">(rowProps, props),
  });
};

/** Owns the disclosure state for a list item and its nested group. */
export const TreeDisclosureItem = ({
  root = false,
  ...props
}: Omit<Collapsible.Root.Props, "ref" | "render"> &
  Pick<ComponentProps<typeof TreeItem>, "root">) => (
  <Collapsible.Root {...props} render={<TreeItem root={root} />} />
);

/** Toggles a list row's panel as a separate button inside TreeDisclosureItem. */
export const TreeDisclosure = (
  props: Omit<Collapsible.Trigger.Props, "children" | "render">,
) => (
  <Collapsible.Trigger
    data-slot="tree-disclosure"
    render={
      <Button
        variant="ghost"
        size="icon-compact"
        className="group-data-indented/tree:size-(--tree-disclosure-size)"
      />
    }
    {...props}
  >
    <ChevronRight
      aria-hidden="true"
      className="rtl:rotate-180 group-data-panel-open/button:rotate-90 rtl:group-data-panel-open/button:rotate-90"
    />
  </Collapsible.Trigger>
);

/** Renders nested items and follows its parent's disclosure state. */
export const TreeGroup = ({
  className,
  id,
  ...props
}: ComponentProps<"ul">) => {
  const tree = useContext(TreeContext);
  const item = useContext(TreeItemContext);

  if (item?.activation === "disclose" && !item.open) return null;

  return (
    <ul
      {...props}
      data-slot="tree-group"
      role={tree ? "group" : "list"}
      id={tree ? item?.groupId : id}
      className={cn("list-none", className)}
    />
  );
};

/** Renders the nested group controlled by TreeDisclosure. */
export const TreeDisclosureGroup = (
  props: Omit<Collapsible.Panel.Props, "ref" | "render">,
) => <Collapsible.Panel {...props} render={<TreeGroup />} />;

const treeLabelVariants = cva("min-w-0 wrap-anywhere whitespace-normal", {
  variants: {
    variant: { muted: "text-muted-foreground" },
  },
});

/** Names a row, including when an expanded branch owns a group. */
export const TreeLabel = ({
  render,
  className,
  variant,
  ...props
}: useRender.ComponentProps<"span"> & {
  variant?: Exclude<VariantProps<typeof treeLabelVariants>["variant"], null>;
}) => {
  const tree = useContext(TreeContext);
  const item = useContext(TreeItemContext);

  return useRender({
    defaultTagName: "span",
    render,
    props: {
      "data-slot": "tree-label",
      id: tree ? item?.labelId : undefined,
      className: cn(treeLabelVariants({ variant }), className),
      ...props,
    },
  });
};

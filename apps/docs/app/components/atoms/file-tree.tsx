import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
} from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "~/components/atoms/button";
import { cn } from "~/lib/utils";

type FileTreeContextValue = {
  readonly value: string | undefined;
  readonly select: (value: string) => void;
  readonly isExpanded: (value: string) => boolean;
  readonly setExpanded: (value: string, open: boolean) => void;
  readonly focused: string | undefined;
  readonly setFocused: (value: string) => void;
};

const FileTreeContext = createContext<FileTreeContextValue | null>(null);
const FolderContext = createContext<string | null>(null);
const DepthContext = createContext(0);

const useFileTree = () => {
  const context = useContext(FileTreeContext);

  if (!context) throw new Error("FileTree parts must render inside FileTree.");

  return context;
};

const useFolderValue = () => {
  const value = useContext(FolderContext);

  if (value === null)
    throw new Error("FileTreeFolder parts must render inside FileTreeFolder.");

  return value;
};

type FileTreeProps = Omit<
  ComponentProps<"div">,
  "ref" | "defaultValue" | "onChange"
> & {
  /** The selected file. */
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?: (value: string) => void;
  /** The open folders. */
  readonly expanded?: ReadonlyArray<string>;
  readonly defaultExpanded?: ReadonlyArray<string>;
  readonly onExpandedChange?: (expanded: ReadonlyArray<string>) => void;
  readonly children: ReactNode;
};

/**
 * A keyboard-navigable tree of folders and files. Selection and open folders
 * work controlled or uncontrolled, like Accordion.
 */
const FileTree = ({
  value: controlledValue,
  defaultValue,
  onValueChange,
  expanded: controlledExpanded,
  defaultExpanded = [],
  onExpandedChange,
  className,
  children,
  onKeyDown,
  ...props
}: FileTreeProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);

  const [uncontrolledExpanded, setUncontrolledExpanded] =
    useState(defaultExpanded);

  const value = controlledValue ?? uncontrolledValue;
  const expanded = controlledExpanded ?? uncontrolledExpanded;
  const [focused, setFocused] = useState(value);

  useEffect(() => {
    if (value !== undefined) setFocused(value);
  }, [value]);

  // oxlint-disable-next-line react/exhaustive-deps -- Recheck the rendered rows after each commit so a hidden focused row leaves a tabbable fallback.
  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!root || root.querySelector('[role="treeitem"][tabindex="0"]')) return;
    const first = root.querySelector<HTMLElement>('[role="treeitem"]');

    if (first?.dataset["value"]) setFocused(first.dataset["value"]);
  });

  const context = useMemo<FileTreeContextValue>(
    () => ({
      value,
      select: (next) => {
        setUncontrolledValue(next);
        onValueChange?.(next);
      },
      isExpanded: (folder) => expanded.includes(folder),
      setExpanded: (folder, open) => {
        const next = expanded.filter((item) => item !== folder);

        if (open) next.push(folder);
        setUncontrolledExpanded(next);
        onExpandedChange?.(next);
      },
      focused,
      setFocused,
    }),
    [expanded, focused, onExpandedChange, onValueChange, value],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);

    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const item = event.target.closest<HTMLElement>('[role="treeitem"]');

    if (!item) return;

    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]'),
    );

    const index = items.indexOf(item);

    const folder = item.hasAttribute("aria-expanded")
      ? item.dataset["value"]
      : undefined;

    const open = item.getAttribute("aria-expanded") === "true";

    const firstChild = item.parentElement?.querySelector<HTMLElement>(
      ':scope > [role="group"] [role="treeitem"]',
    );

    const parent = item
      .closest('[role="group"]')
      ?.parentElement?.querySelector<HTMLElement>(':scope > [role="treeitem"]');

    const move = (target: HTMLElement | null | undefined) => {
      event.preventDefault();

      if (!target) return;
      target.focus();

      if (target.dataset["value"]) setFocused(target.dataset["value"]);
    };

    switch (event.key) {
      case "ArrowDown":
        return move(items[index + 1]);
      case "ArrowUp":
        return move(items[index - 1]);
      case "Home":
        return move(items[0]);
      case "End":
        return move(items.at(-1));
      case "ArrowRight":
        if (!folder) return;

        if (open) return move(firstChild);
        event.preventDefault();

        return context.setExpanded(folder, true);
      case "ArrowLeft":
        if (folder && open) {
          event.preventDefault();

          return context.setExpanded(folder, false);
        }

        return move(parent);
    }
  };

  return (
    <FileTreeContext.Provider value={context}>
      <div
        ref={rootRef}
        role="tree"
        data-slot="file-tree"
        className={cn("flex flex-col", className)}
        onKeyDown={handleKeyDown}
        {...props}
      >
        {children}
      </div>
    </FileTreeContext.Provider>
  );
};

/** Groups a folder's trigger with its content. `value` is the folder's path. */
const FileTreeFolder = ({
  value,
  className,
  ...props
}: ComponentProps<"div"> & { readonly value: string }) => (
  <FolderContext.Provider value={value}>
    <div
      role="none"
      data-slot="file-tree-folder"
      className={cn("flex flex-col", className)}
      {...props}
    />
  </FolderContext.Provider>
);

const rowClassName =
  "w-full justify-start pr-1 pl-(--tree-indent) aria-expanded:bg-transparent hover:bg-transparent dark:hover:bg-transparent";

const rowStyle = (
  indent: number,
  style: ComponentProps<typeof Button>["style"],
): ComponentProps<typeof Button>["style"] => {
  const indentation = { "--tree-indent": `${indent}px` };

  return typeof style === "function"
    ? (state) => ({ ...indentation, ...style(state) })
    : { ...indentation, ...style };
};

/** The folder row. Clicking it, or ArrowRight and ArrowLeft, opens and closes the folder. */
const FileTreeFolderTrigger = ({
  active = false,
  className,
  style,
  children,
  onClick,
  onFocus,
  ...props
}: ComponentProps<typeof Button> & {
  /** Marks the folder the current context points at, such as the active target. */
  readonly active?: boolean;
}) => {
  const tree = useFileTree();
  const value = useFolderValue();
  const depth = useContext(DepthContext);
  const open = tree.isExpanded(value);

  return (
    <Button
      role="treeitem"
      variant="ghost"
      data-slot="file-tree-folder-trigger"
      data-value={value}
      tabIndex={tree.focused === value ? 0 : -1}
      aria-expanded={open}
      data-active={active || undefined}
      className={cn(rowClassName, "data-active:font-semibold", className)}
      // oxlint-disable-next-line shadcn/no-inline-styles -- Merge the tree indent variable with Base UI's state-dependent style prop.
      style={rowStyle(depth * 12 + 4, style)}
      onFocus={(event) => {
        tree.setFocused(value);
        onFocus?.(event);
      }}
      onClick={(event) => {
        tree.setExpanded(value, !open);
        onClick?.(event);
      }}
      {...props}
    >
      {open ? <ChevronDown /> : <ChevronRight />}
      {open ? (
        <FolderOpen className="text-muted-foreground" />
      ) : (
        <Folder className="text-muted-foreground" />
      )}
      {children}
    </Button>
  );
};

/** The folder's children. They unmount while the folder is closed. */
const FileTreeFolderContent = ({
  className,
  ...props
}: ComponentProps<"div">) => {
  const tree = useFileTree();
  const value = useFolderValue();
  const depth = useContext(DepthContext);

  if (!tree.isExpanded(value)) return null;

  return (
    <DepthContext.Provider value={depth + 1}>
      <div
        role="group"
        data-slot="file-tree-folder-content"
        className={cn("flex flex-col", className)}
        {...props}
      />
    </DepthContext.Provider>
  );
};

/** A selectable file row. `value` is the file's path. */
const FileTreeFile = ({
  value,
  className,
  style,
  children,
  onClick,
  onFocus,
  ...props
}: ComponentProps<typeof Button> & { readonly value: string }) => {
  const tree = useFileTree();
  const depth = useContext(DepthContext);
  const selected = tree.value === value;

  return (
    <Button
      role="treeitem"
      variant="ghost"
      data-slot="file-tree-file"
      data-value={value}
      tabIndex={tree.focused === value ? 0 : -1}
      aria-selected={selected}
      aria-current={selected ? "true" : undefined}
      className={cn(
        rowClassName,
        "aria-selected:bg-accent aria-selected:hover:bg-accent dark:aria-selected:hover:bg-accent",
        className,
      )}
      // oxlint-disable-next-line shadcn/no-inline-styles -- Merge the tree indent variable with Base UI's state-dependent style prop.
      style={rowStyle(depth * 12 + 20, style)}
      onFocus={(event) => {
        tree.setFocused(value);
        onFocus?.(event);
      }}
      onClick={(event) => {
        tree.select(value);
        onClick?.(event);
      }}
      {...props}
    >
      <FileCode2 />
      {children}
    </Button>
  );
};

const fileTreeStatusColors = {
  none: "",
  added: "text-success-text",
  changed: "text-warning-text",
};

type FileTreeStatus = keyof typeof fileTreeStatusColors;

type FileTreeStatusProps = ComponentProps<"span"> & {
  status?: FileTreeStatus | null | undefined;
};

/** The row's name, truncated to one line, underlined on hover, and colored by change status. */
const FileTreeLabel = ({
  className,
  status,
  ...props
}: FileTreeStatusProps) => (
  <span
    data-slot="file-tree-label"
    data-status={status ?? undefined}
    className={cn(
      "truncate underline-offset-2 group-hover/button:underline",
      fileTreeStatusColors[status ?? "none"],
      className,
    )}
    {...props}
  />
);

/** Add a visual change marker to a row that already describes its status. */
const FileTreeStatusMarker = ({
  className,
  status,
  variant = "text",
  ...props
}: FileTreeStatusProps & { variant?: "text" | "dot" }) => (
  <span
    {...props}
    aria-hidden="true"
    data-slot="file-tree-status-marker"
    data-status={status ?? undefined}
    className={cn(
      "ms-auto shrink-0",
      variant === "dot"
        ? "me-1.5 size-1.5 rounded-full bg-current"
        : "px-1 font-mono text-xs",
      fileTreeStatusColors[status ?? "none"],
      className,
    )}
  />
);

export {
  FileTree,
  FileTreeFile,
  FileTreeFolder,
  FileTreeFolderContent,
  FileTreeFolderTrigger,
  FileTreeLabel,
  FileTreeStatusMarker,
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Check,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Pencil,
} from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { expect, fireEvent } from "storybook/test";
import { Button } from "~/components/atoms/button";
import { Checkbox } from "~/components/atoms/checkbox";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";
import {
  Tree,
  TreeBranch,
  TreeDisclosure,
  TreeDisclosureGroup,
  TreeDisclosureItem,
  TreeGroup,
  TreeItem,
  TreeLabel,
  TreeNodeIcon,
  TreeRow,
} from "~/components/atoms/tree";
import jsxSources from "./tree.stories.tsx?story-jsx";
import renderSources from "./tree.stories.tsx?story-renders";

type GuidesStoryArgs = Pick<
  ComponentProps<typeof Tree>,
  | "mode"
  | "className"
  | "guides"
  | "indentation"
  | "highlightPath"
  | "defaultValue"
> & {
  rowSize?: ComponentProps<typeof TreeRow>["size"];
  branchVariant?: ComponentProps<typeof TreeBranch>["variant"];
};

/**
 * Use `mode="tree"` for selectable rows with arrow-key navigation. Use
 * `mode="list"` for static hierarchies or rows with independently tabbable controls.
 *
 * In tree mode, give selectable items and folders unique values. Set
 * `activation="disclose"` on a folder to open or close its `TreeGroup`.
 * Selection and expansion props belong to tree mode. For a separate disclosure
 * button in list mode, use `TreeDisclosureItem`, `TreeDisclosure`, and
 * `TreeDisclosureGroup`.
 *
 * ```text
 * Tree (16 px indentation by default)
 * └── TreeItem
 *     ├── TreeBranch (optional)
 *     ├── TreeRow
 *     │   ├── TreeNodeIcon (optional)
 *     │   └── TreeLabel
 *     └── TreeGroup
 *         └── TreeItem …
 * ```
 *
 * Use `TreeRow size="sm"` for a tighter gap and zero horizontal padding.
 * Use `TreeItem root` for a top-level node that starts the guides. Set the
 * `TreeBranch` variant to `elbow`, `line`, or `circle`.
 * Use `fork` when an elbow's sibling rail needs a different stroke. The sibling
 * stroke starts at the elbow's midpoint, including when the label wraps.
 * Place `TreeNodeIcon` first in `TreeRow` to connect the row to the guides.
 * Its junction connects to the child rail when the folder opens.
 *
 * Guides default to a 1px solid line in the border color. In tree mode,
 * `highlightPath` traces the selection in the primary color. Closing a folder
 * stops the highlight at that folder while its descendant stays selected.
 * Override `--tree-guide-style`, `--tree-guide-width`, and `--tree-guide-color`
 * or their `--tree-path-*` counterparts through the Tree's `className`.
 * The path inherits the guide pattern and width by default.
 *
 * See [RepositoryFileTree](?path=/story/recipe-builder-repositoryfiletree--default)
 * and [TargetModuleTree](?path=/story/recipe-builder-targetmoduletree--default)
 * for complete Recipe Builder examples.
 */
const meta = {
  title: "atoms/Tree",
  component: Tree,
  tags: ["autodocs"],
  args: { mode: "tree" },
} satisfies Meta<typeof Tree>;

export default meta;

type Story = StoryObj<typeof meta>;

const showTreeState = { arg: "mode", eq: "tree" };

const defaultControls = {
  include: [
    "mode",
    "aria-label",
    "indentation",
    "defaultExpanded",
    "defaultValue",
  ],
};

const compositionControls = { disable: true };

/** Open a branch, move between rows with the arrow keys, and select a file with Enter. */
export const Default: Story = {
  args: {
    "aria-label": "Files",
    className: "w-full max-w-sm",
    indentation: 16,
    defaultExpanded: ["src"],
    defaultValue: "src/index.ts",
  },
  argTypes: {
    mode: { control: "inline-radio", options: ["tree", "list"] },
    indentation: { control: { type: "number", min: 0, step: 1 } },
    defaultExpanded: { control: "check", options: ["src"], if: showTreeState },
    defaultValue: {
      control: "select",
      options: ["src/index.ts", "src/types.ts", "README.md"],
      if: showTreeState,
    },
  },
  parameters: {
    controls: defaultControls,
    docs: { controls: defaultControls, source: { type: "dynamic" } },
  },
  render: function RenderDefault(args) {
    // Apply edits to the initial state when Storybook changes the defaults.
    return (
      <Tree
        {...args}
        key={JSON.stringify([
          args.mode,
          args.defaultExpanded,
          args.defaultValue,
        ])}
      >
        <TreeItem
          value="src"
          activation={args.mode === "tree" ? "disclose" : undefined}
        >
          <TreeRow>
            {args.mode === "tree" && (
              <ChevronRight
                aria-hidden="true"
                className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
              />
            )}
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <TreeItem value="src/index.ts">
              <TreeRow>
                <TreeLabel>index.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
            <TreeItem value="src/types.ts">
              <TreeRow>
                <TreeLabel>types.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
        <TreeItem value="README.md">
          <TreeRow>
            <TreeLabel>README.md</TreeLabel>
          </TreeRow>
        </TreeItem>
      </Tree>
    );
  },
};

/** Show the complete hierarchy with ordinary list rows. */
export const Static: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: jsxSources["RenderStatic"] } },
  },
  render: function RenderStatic() {
    return (
      <Tree className="w-full max-w-sm" mode="list" aria-label="Files">
        <TreeItem>
          <TreeRow>
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <TreeItem>
              <TreeRow>
                <TreeLabel>index.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
            <TreeItem>
              <TreeRow>
                <TreeLabel>types.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
        <TreeItem>
          <TreeRow>
            <TreeLabel>README.md</TreeLabel>
          </TreeRow>
        </TreeItem>
      </Tree>
    );
  },
};

/** Compose icons next to the label. Use the row's open state to swap folder icons. */
export const WithIcons: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: jsxSources["RenderIcons"] } },
  },
  render: function RenderIcons() {
    return (
      <Tree
        className="w-full max-w-sm"
        mode="tree"
        aria-label="Files"
        defaultExpanded={["src"]}
      >
        <TreeItem value="src" activation="disclose">
          <TreeRow>
            {({ open }) => {
              const Icon = open ? FolderOpen : Folder;

              return (
                <>
                  <Icon aria-hidden="true" className="size-4" />
                  <TreeLabel>src</TreeLabel>
                </>
              );
            }}
          </TreeRow>
          <TreeGroup>
            <TreeItem value="src/index.ts">
              <TreeRow>
                <FileText aria-hidden="true" className="size-4" />
                <TreeLabel>index.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
    );
  },
};

/** Place independently tabbable checkboxes on either side of the label. */
export const WithCheckboxes: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: jsxSources["RenderCheckboxes"] } },
  },
  render: function RenderCheckboxes() {
    return (
      <Tree mode="list" aria-label="Files to include">
        <TreeItem>
          <TreeRow>
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <TreeItem>
              <TreeRow>
                <Checkbox id="tree-include-index" defaultChecked />
                <TreeLabel render={<Label htmlFor="tree-include-index" />}>
                  index.ts
                </TreeLabel>
              </TreeRow>
            </TreeItem>
            <TreeItem>
              <TreeRow>
                <TreeLabel render={<Label htmlFor="tree-include-types" />}>
                  types.ts
                </TreeLabel>
                <Checkbox id="tree-include-types" />
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
    );
  },
};

/** Replace the label with an input and save with the checkmark or Enter. Press Escape to cancel. */
export const WithInlineEditing: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: renderSources["RenderInlineEditing"] } },
  },
  render: function RenderInlineEditing() {
    const [filename, setFilename] = useState("index.ts");
    const [draft, setDraft] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const actionRef = useRef<HTMLButtonElement>(null);
    const editing = draft !== null;

    useEffect(() => {
      if (editing) inputRef.current?.focus();
    }, [editing]);

    const finishEditing = () => {
      setDraft(null);
      actionRef.current?.focus();
    };

    const save = () => {
      const name = draft?.trim();

      if (!name) {
        inputRef.current?.focus();

        return;
      }

      setFilename(name);
      finishEditing();
    };

    return (
      <Tree mode="list" aria-label="Editable files">
        <TreeItem>
          <TreeRow>
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <TreeItem>
              <TreeRow>
                {editing ? (
                  <Input
                    ref={inputRef}
                    aria-label="Filename"
                    className="max-w-56"
                    value={draft}
                    onChange={(event) => setDraft(event.currentTarget.value)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;

                      if (event.key === "Enter") {
                        event.preventDefault();
                        save();
                      }

                      if (event.key === "Escape") {
                        event.preventDefault();
                        finishEditing();
                      }
                    }}
                  />
                ) : (
                  <TreeLabel>{filename}</TreeLabel>
                )}
                <Button
                  ref={actionRef}
                  variant="ghost"
                  size="icon-compact"
                  aria-label={editing ? "Save filename" : "Edit filename"}
                  onClick={editing ? save : () => setDraft(filename)}
                >
                  {editing ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Pencil aria-hidden="true" />
                  )}
                </Button>
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
    );
  },
};

/** Put a separate disclosure button in a list row. */
export const WithDisclosure: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: jsxSources["RenderDisclosure"] } },
  },
  render: function RenderDisclosure() {
    return (
      <Tree className="w-full max-w-sm" mode="list" aria-label="Files">
        <TreeDisclosureItem defaultOpen>
          <TreeRow>
            <TreeDisclosure aria-label="Toggle src folder" />
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeDisclosureGroup aria-label="src files">
            <TreeItem>
              <TreeRow>
                <TreeLabel>index.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeDisclosureGroup>
        </TreeDisclosureItem>
      </Tree>
    );
  },
};

/** Render a row as an anchor. Arrow keys disclose branches and Enter follows links. */
export const WithLinks: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: renderSources["RenderLinks"] } },
  },
  render: function RenderLinks() {
    const id = useId();
    const [section, setSection] = useState("overview");

    useEffect(() => {
      const prefix = "#" + id + "-";

      const syncSection = () => {
        const hash = window.location.hash;

        setSection(
          hash.startsWith(prefix) ? hash.slice(prefix.length) : "overview",
        );
      };

      syncSection();
      window.addEventListener("hashchange", syncSection);

      return () => window.removeEventListener("hashchange", syncSection);
    }, [id]);

    return (
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Tree
          mode="tree"
          aria-label="Documentation sections"
          value={section}
          onValueChange={setSection}
        >
          <TreeItem value="overview">
            <TreeRow render={<a href={`#${id}-overview`} />}>
              <TreeLabel>Overview</TreeLabel>
            </TreeRow>
          </TreeItem>
          <TreeItem value="reference" activation="disclose">
            <TreeRow render={<a href={`#${id}-reference`} />}>
              <ChevronRight
                aria-hidden="true"
                className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
              />
              <TreeLabel>Reference</TreeLabel>
            </TreeRow>
            <TreeGroup>
              <TreeItem value="rows">
                <TreeRow render={<a href={`#${id}-rows`} />}>
                  <TreeLabel>Rows</TreeLabel>
                </TreeRow>
              </TreeItem>
            </TreeGroup>
          </TreeItem>
        </Tree>
        <article aria-label="Tree documentation" className="space-y-3">
          <section
            id={id + "-overview"}
            className="rounded-md border p-2 target:border-primary"
          >
            <h2>Overview</h2>
          </section>
          <section
            id={id + "-reference"}
            className="rounded-md border p-2 target:border-primary"
          >
            <h2>Reference</h2>
          </section>
          <section
            id={id + "-rows"}
            className="rounded-md border p-2 target:border-primary"
          >
            <h2>Rows</h2>
          </section>
        </article>
      </div>
    );
  },
};

export const ShouldDiscloseBranchLinksWithArrowKeys: Story = {
  ...WithLinks,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const reference = canvas.getByRole("treeitem", { name: "Reference" });
    const hash = window.location.hash;

    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    await expect(reference).toHaveAttribute("aria-expanded", "true");
    await expect(reference).toHaveFocus();
    await expect(window.location.hash).toBe(hash);

    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("treeitem", { name: "Rows" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect(reference).toHaveAttribute("aria-expanded", "false");
    await expect(reference).toHaveFocus();
    await expect(window.location.hash).toBe(hash);
  },
};

export const ShouldKeepSelectionOnModifiedLinkClicks: Story = {
  ...WithLinks,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    const rows = canvas.getByRole("treeitem", { name: "Rows" });
    const overview = canvas.getByRole("treeitem", { name: "Overview" });

    // Cancel navigation after Tree has handled the click.
    const keepTestFrame = (event: MouseEvent) => event.preventDefault();
    window.addEventListener("click", keepTestFrame);

    try {
      await fireEvent.click(rows, { metaKey: true });
      await expect(overview).toHaveAttribute("aria-selected", "true");
      await fireEvent.click(rows, { ctrlKey: true });
      await expect(overview).toHaveAttribute("aria-selected", "true");
    } finally {
      window.removeEventListener("click", keepTestFrame);
    }
  },
};

/** Use className to make the guides dotted and the selected path thicker and solid. */
export const WithGuides = {
  args: {
    mode: "tree",
    guides: true,
    indentation: 16,
    rowSize: "default",
    branchVariant: "elbow",
    defaultValue: "src/services/api.ts",
  },
  argTypes: {
    guides: { control: "boolean" },
    indentation: { control: { type: "number", min: 0, step: 1 } },
    rowSize: { control: "inline-radio", options: ["default", "sm"] },
    branchVariant: {
      control: "inline-radio",
      options: ["elbow", "line", "circle"],
    },
  },
  parameters: {
    controls: {
      include: ["guides", "indentation", "branchVariant"],
    },
    docs: { source: { code: renderSources["RenderGuides"] } },
  },
  render: function RenderGuides({
    // oxlint-disable-next-line shadcn/no-arbitrary-values, shadcn/no-restyle -- Demonstrate Tree's connector overrides with theme tokens.
    className = "w-full max-w-sm [--tree-guide-style:dotted] [--tree-guide-width:2px] [--tree-guide-color:var(--muted-foreground)] [--tree-path-style:solid] [--tree-path-width:3px] [--tree-path-color:var(--info)]",
    guides = true,
    indentation,
    rowSize,
    branchVariant,
    highlightPath = true,
    defaultValue,
  }) {
    return (
      <Tree
        mode="tree"
        guides={guides}
        aria-label="Files"
        defaultExpanded={["project", "src", "src/services"]}
        defaultValue={defaultValue}
        highlightPath={highlightPath}
        className={className}
        indentation={indentation}
      >
        <TreeItem root value="project" activation="disclose">
          <TreeRow size={rowSize}>
            <ChevronRight
              aria-hidden="true"
              className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
            />
            <Folder aria-hidden="true" className="size-4" />
            <TreeLabel>project</TreeLabel>
          </TreeRow>
          <TreeGroup>
            <TreeItem value="src" activation="disclose">
              <TreeBranch variant={branchVariant} />
              <TreeRow size={rowSize}>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
                />
                <TreeLabel>src</TreeLabel>
              </TreeRow>
              <TreeGroup>
                <TreeItem value="src/services" activation="disclose">
                  <TreeBranch variant={branchVariant} />
                  <TreeRow size={rowSize}>
                    <TreeNodeIcon />
                    <TreeLabel>services</TreeLabel>
                  </TreeRow>
                  <TreeGroup>
                    <TreeItem value="src/services/api.ts">
                      <TreeBranch variant={branchVariant} />
                      <TreeRow size={rowSize}>
                        <TreeNodeIcon />
                        <FileText aria-hidden="true" className="size-4" />
                        <TreeLabel>api.ts</TreeLabel>
                      </TreeRow>
                    </TreeItem>
                  </TreeGroup>
                </TreeItem>
                <TreeItem value="src/index.ts">
                  <TreeBranch variant={branchVariant} />
                  <TreeRow size={rowSize}>
                    <TreeNodeIcon />
                    <TreeLabel>index.ts</TreeLabel>
                  </TreeRow>
                </TreeItem>
              </TreeGroup>
            </TreeItem>
            <TreeItem value="package.json">
              <TreeRow size={rowSize}>
                <FileText aria-hidden="true" className="size-4" />
                <TreeLabel>package.json</TreeLabel>
              </TreeRow>
            </TreeItem>
            <TreeItem value="README.md">
              <TreeBranch variant={branchVariant} />
              <TreeRow size={rowSize}>
                <FileText aria-hidden="true" className="size-4" />
                <TreeLabel>README.md</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
    );
  },
} satisfies StoryObj<GuidesStoryArgs>;

/** Select another file to move the highlight. Click services to change its junction into a line. */
export const WithNodeIcons = {
  ...WithGuides,
  args: {
    ...WithGuides.args,
    className: "w-full max-w-sm",
    highlightPath: true,
  },
  argTypes: {
    ...WithGuides.argTypes,
    highlightPath: { control: "boolean" },
  },
  parameters: {
    ...WithGuides.parameters,
    controls: { include: ["highlightPath"] },
  },
} satisfies StoryObj<GuidesStoryArgs>;

/** Align a branch with a separate disclosure button in a small list row. */
export const WithGuidesAndDisclosure = {
  ...WithGuides,
  args: {
    mode: "list",
    guides: true,
    indentation: 16,
    rowSize: "sm",
    branchVariant: "elbow",
  },
  parameters: {
    controls: { include: ["rowSize", "indentation"] },
    docs: { source: { code: renderSources["RenderGuidesAndDisclosure"] } },
  },
  render: function RenderGuidesAndDisclosure({
    guides = true,
    indentation,
    rowSize,
    branchVariant,
  }) {
    return (
      <Tree
        mode="list"
        guides={guides}
        aria-label="Files"
        className="w-full max-w-sm"
        indentation={indentation}
      >
        <TreeDisclosureItem root defaultOpen>
          <TreeRow size={rowSize}>
            <TreeDisclosure aria-label="Toggle src folder" />
            <TreeLabel>src</TreeLabel>
          </TreeRow>
          <TreeDisclosureGroup aria-label="src files">
            <TreeItem>
              <TreeBranch variant={branchVariant} />
              <TreeRow size={rowSize}>
                <FileText aria-hidden="true" className="size-4" />
                <TreeLabel>index.ts</TreeLabel>
              </TreeRow>
            </TreeItem>
            <TreeItem>
              <TreeBranch variant={branchVariant} />
              <TreeRow size={rowSize}>
                <FileText aria-hidden="true" className="size-4" />
                <TreeLabel>README.md</TreeLabel>
              </TreeRow>
            </TreeItem>
          </TreeDisclosureGroup>
        </TreeDisclosureItem>
      </Tree>
    );
  },
} satisfies StoryObj<GuidesStoryArgs>;

export const ShouldConnectRootGuides = {
  ...WithGuides,
  args: {
    ...WithGuides.args,
    rowSize: "sm",
    branchVariant: "circle",
    defaultValue: undefined,
  },
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const tree = canvas.getByRole("tree", { name: "Files" });
    const root = canvas.getByRole("treeitem", { name: "project" });
    const child = canvas.getByRole("treeitem", { name: "src" });
    const branch = child.previousElementSibling;

    if (!branch) throw new Error("Expected a branch below the root");

    const stem = getComputedStyle(root, "::after");
    const marker = getComputedStyle(branch, "::after");
    const rootBounds = root.getBoundingClientRect();
    const branchBounds = branch.getBoundingClientRect();

    await expect(
      branchBounds.left - tree.getBoundingClientRect().left,
    ).toBeCloseTo(16);
    await expect(stem.content).toBe('""');
    await expect(
      rootBounds.left + Number.parseFloat(stem.insetInlineStart),
    ).toBeCloseTo(branchBounds.left);
    await expect(rootBounds.bottom).toBeCloseTo(branchBounds.top);
    await expect(marker.content).toBe('""');
    await expect(marker.borderRadius).toBe("50%");

    await userEvent.tab();
    await expect(root).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(root).toHaveAttribute("aria-expanded", "false");
    await expect(child).not.toBeInTheDocument();
    await expect(getComputedStyle(root, "::after").content).toBe("none");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(canvas.getByRole("treeitem", { name: "src" })).toHaveFocus();
  },
} satisfies StoryObj<GuidesStoryArgs>;

export const ShouldJoinNodeIconsToGuides = {
  ...WithGuides,
  args: {
    ...WithGuides.args,
    branchVariant: "circle",
    rowSize: "sm",
  },
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const tree = canvas.getByRole("tree", { name: "Files" });
    const services = canvas.getByRole("treeitem", { name: "services" });
    const api = canvas.getByRole("treeitem", { name: "api.ts" });
    const index = canvas.getByRole("treeitem", { name: "index.ts" });
    const root = canvas.getByRole("treeitem", { name: "project" });
    const readme = canvas.getByRole("treeitem", { name: "README.md" });
    const junction = services.querySelector('[data-slot="tree-node-icon"]');
    const leaf = api.querySelector('[data-slot="tree-node-icon"]');
    const incoming = api.previousElementSibling;
    const sibling = index.previousElementSibling;
    const continuation = services.closest('[data-slot="tree-item"]');
    const readmeBranch = readme.previousElementSibling;

    if (
      !junction ||
      !leaf ||
      !incoming ||
      !sibling ||
      !continuation ||
      !readmeBranch
    )
      throw new Error("Expected connectors for the branch and file");

    const junctionBounds = junction.getBoundingClientRect();
    const leafBounds = leaf.getBoundingClientRect();
    const branchBounds = incoming.getBoundingClientRect();
    const junctionStyle = getComputedStyle(junction, "::after");
    const leafStroke = getComputedStyle(leaf, "::before");
    const offPath = getComputedStyle(sibling, "::before");
    const siblingRail = getComputedStyle(continuation, "::before");
    const readmeStroke = getComputedStyle(readmeBranch, "::before");
    const rootStem = getComputedStyle(root, "::after");
    const theme = getComputedStyle(tree);
    const pathColor = theme.getPropertyValue("--info").trim();
    const guideColor = theme.getPropertyValue("--muted-foreground").trim();

    await expect(incoming).toHaveAttribute("data-variant", "circle");
    await expect(branchBounds.right).toBeCloseTo(leafBounds.left);
    await expect(branchBounds.left).toBeCloseTo(
      junctionBounds.left + junctionBounds.width / 2,
    );
    await expect(junctionStyle.content).toBe('""');
    await expect(junctionStyle.borderInlineStart).toBe(
      `3px solid ${pathColor}`,
    );
    await expect(leafStroke.borderBlockEnd).toBe(`3px solid ${pathColor}`);
    await expect(offPath.borderBlockEnd).toBe(`2px dotted ${guideColor}`);
    await expect(rootStem.borderInlineStart).toBe(`3px solid ${pathColor}`);
    await expect(readmeStroke.borderInlineStart).toBe(
      `2px dotted ${guideColor}`,
    );
    await expect(leaf).toHaveAttribute("aria-hidden", "true");
    await expect(getComputedStyle(leaf, "::after").content).toBe("none");

    await userEvent.tab();
    await expect(api).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect(services).toHaveFocus();
    await expect(services).toHaveAttribute("aria-expanded", "false");
    await expect(junctionStyle.content).toBe("none");
    await expect(api).not.toBeInTheDocument();
    await expect(rootStem.borderInlineStart).toBe(`3px solid ${pathColor}`);
    await expect(services).not.toHaveAttribute("aria-selected");

    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}");
    await expect(index).toHaveFocus();
    await expect(
      canvas.getByRole("treeitem", { name: "api.ts" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect(index).toHaveAttribute("aria-selected", "true");
    await expect(offPath.borderBlockEnd).toBe(`3px solid ${pathColor}`);
    await expect(siblingRail.borderInlineStart).toBe(`3px solid ${pathColor}`);
    await expect(junctionStyle.borderInlineStart).toBe(
      `2px dotted ${guideColor}`,
    );
    await expect(junctionStyle.content).toBe('""');

    await userEvent.keyboard("{End}{Enter}");
    await expect(readme).toHaveFocus();
    await expect(readmeStroke.borderInlineStart).toBe(`3px solid ${pathColor}`);
    await userEvent.keyboard("{Home}");
    await expect(root).toHaveFocus();
  },
} satisfies StoryObj<GuidesStoryArgs>;

export const ShouldKeepRailThroughMissingBranch = {
  ...WithGuides,
  args: {
    ...WithGuides.args,
    className: "w-full max-w-sm [--tree-path-width:3px]",
    rowSize: "sm",
    branchVariant: "line",
  },
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const file = canvas.getByRole("treeitem", { name: "package.json" });
    const omitted = file.closest('[data-slot="tree-item"]');
    const following = canvas.getByRole("treeitem", { name: "README.md" });
    const branch = following.previousElementSibling;

    if (!omitted || !branch)
      throw new Error("Expected an omitted and a drawn branch");

    const rail = getComputedStyle(omitted, "::before");
    const highlighted = getComputedStyle(omitted, "::after");

    await expect(omitted.querySelector('[data-slot="tree-branch"]')).toBeNull();
    await expect(rail.content).toBe('""');
    await expect(rail.borderInlineStartWidth).toBe("1px");
    await expect(
      omitted.getBoundingClientRect().left +
        Number.parseFloat(rail.insetInlineStart),
    ).toBeCloseTo(branch.getBoundingClientRect().left);
    await expect(getComputedStyle(following).paddingInlineStart).toBe("0px");
    await expect(highlighted.content).toBe("none");

    await userEvent.click(file);
    await expect(highlighted.content).toBe('""');
    await expect(highlighted.borderInlineStartWidth).toBe("3px");
    await expect(Number.parseFloat(highlighted.height)).toBeCloseTo(
      file.getBoundingClientRect().height / 2,
    );
    await expect(rail.borderInlineStartWidth).toBe("1px");

    await userEvent.click(following);
    await expect(highlighted.content).toBe("none");
    await expect(rail.borderInlineStartWidth).toBe("3px");
    await expect(branch).toHaveAttribute("data-variant", "line");
    await expect(getComputedStyle(branch, "::before").borderBlockEndWidth).toBe(
      "0px",
    );
  },
} satisfies StoryObj<GuidesStoryArgs>;

export const ShouldAlignBranchWithDisclosure = {
  ...WithGuidesAndDisclosure,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const disclosure = canvas.getByRole("button", {
      name: "Toggle src folder",
    });

    const row = disclosure.closest('[data-slot="tree-row"]');
    const icon = disclosure.querySelector("svg");

    const elbow = canvas
      .getByText("index.ts", { exact: true })
      .closest('[data-slot="tree-row"]')?.previousElementSibling;

    if (!row || !icon || !elbow)
      throw new Error("Expected a chevron above a child branch");

    const { left, width } = icon.getBoundingClientRect();
    const stem = getComputedStyle(row, "::after");

    await expect(getComputedStyle(row).paddingInlineStart).toBe("0px");
    await expect(stem.content).toBe('""');
    await expect(left + width / 2).toBeCloseTo(
      elbow.getBoundingClientRect().left,
    );
    await expect(
      row.getBoundingClientRect().left +
        Number.parseFloat(stem.insetInlineStart),
    ).toBeCloseTo(left + width / 2);

    await userEvent.click(disclosure);
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(getComputedStyle(row, "::after").content).toBe("none");
  },
} satisfies StoryObj<GuidesStoryArgs>;

export const ShouldKeepIndentationWithGuidesHidden = {
  ...WithGuidesAndDisclosure,
  args: { ...WithGuidesAndDisclosure.args, indentation: 32, guides: false },
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
    const disclosure = canvas.getByRole("button", {
      name: "Toggle src folder",
    });

    const parent = disclosure.closest('[data-slot="tree-row"]');

    const child = canvas
      .getByText("index.ts", { exact: true })
      .closest('[data-slot="tree-row"]');

    const parentIcon = disclosure.querySelector("svg");
    const childIcon = child?.querySelector("svg");
    const elbow = child?.previousElementSibling;

    if (!parent || !parentIcon || !childIcon || !elbow)
      throw new Error("Expected a chevron and a child file icon");

    const rootBounds = parentIcon.getBoundingClientRect();
    const childBounds = childIcon.getBoundingClientRect();
    await expect(
      childBounds.left +
        childBounds.width / 2 -
        (rootBounds.left + rootBounds.width / 2),
    ).toBeCloseTo(32);
    await expect(getComputedStyle(parent, "::after").content).toBe("none");
    await expect(getComputedStyle(elbow, "::before").content).toBe("none");
  },
} satisfies StoryObj<GuidesStoryArgs>;

/** Own expansion and selection in the caller so external controls can update both. */
export const ControlledState: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: renderSources["RenderControlledState"] } },
  },
  render: function RenderControlledState() {
    const [expanded, setExpanded] = useState<ReadonlyArray<string>>(["src"]);

    const [selected, setSelected] = useState<string | undefined>(
      "src/index.ts",
    );

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setExpanded([])}>
            Collapse all
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelected(undefined)}
          >
            Clear selection
          </Button>
        </div>
        <Tree
          mode="tree"
          aria-label="Files"
          expanded={expanded}
          onExpandedChange={setExpanded}
          value={selected}
          onValueChange={setSelected}
        >
          <TreeItem value="src" activation="disclose">
            <TreeRow>
              <ChevronRight
                aria-hidden="true"
                className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
              />
              <TreeLabel>src</TreeLabel>
            </TreeRow>
            <TreeGroup>
              <TreeItem value="src/index.ts">
                <TreeRow>
                  <TreeLabel>index.ts</TreeLabel>
                </TreeRow>
              </TreeItem>
            </TreeGroup>
          </TreeItem>
          <TreeItem value="README.md">
            <TreeRow>
              <TreeLabel>README.md</TreeLabel>
            </TreeRow>
          </TreeItem>
        </Tree>
      </div>
    );
  },
};

/** Render each branch and call the same renderer inside its group for the children. */
export const Recursive: Story = {
  parameters: {
    controls: compositionControls,
    docs: { source: { code: renderSources["RenderRecursive"] } },
  },
  render: function RenderRecursive() {
    type Entry = {
      name: string;
      children?: ReadonlyArray<Entry>;
    };

    const files: ReadonlyArray<Entry> = [
      {
        name: "src",
        children: [
          { name: "services", children: [{ name: "api.ts" }] },
          { name: "index.ts" },
        ],
      },
      { name: "README.md" },
    ];

    const renderEntries = (
      entries: ReadonlyArray<Entry>,
      parent = "",
    ): ReactNode => {
      const items: Array<ReactNode> = [];

      for (const { name, children } of entries) {
        const path = parent + name;

        items.push(
          <TreeItem
            key={path}
            value={path}
            activation={children ? "disclose" : undefined}
          >
            <TreeRow>
              {children && (
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 group-data-open/tree-row:rotate-90 rtl:rotate-180"
                />
              )}
              <TreeLabel>{name}</TreeLabel>
            </TreeRow>
            {children && (
              <TreeGroup>{renderEntries(children, path + "/")}</TreeGroup>
            )}
          </TreeItem>,
        );
      }

      return items;
    };

    return (
      <Tree
        className="w-full max-w-sm"
        mode="tree"
        aria-label="Files"
        defaultExpanded={["src", "src/services"]}
      >
        {renderEntries(files)}
      </Tree>
    );
  },
};

export const ShouldSaveOrCancelInlineEditing: Story = {
  ...WithInlineEditing,
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const edit = canvas.getByRole("button", { name: "Edit filename" });

    await userEvent.click(edit);
    const filename = canvas.getByRole("textbox", { name: "Filename" });

    await expect(filename).toHaveFocus();
    await expect(filename).toHaveValue("index.ts");
    await userEvent.clear(filename);
    await userEvent.type(filename, "main.ts");
    await userEvent.tab();

    const save = canvas.getByRole("button", { name: "Save filename" });

    await expect(save).toHaveFocus();
    await userEvent.click(save);
    await expect(canvas.getByText("main.ts")).toBeVisible();
    await expect(edit).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    const rename = canvas.getByRole("textbox", { name: "Filename" });

    await userEvent.clear(rename);
    await userEvent.type(rename, "app.ts{Enter}");
    await expect(canvas.getByText("app.ts")).toBeVisible();
    await expect(edit).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    const cancel = canvas.getByRole("textbox", { name: "Filename" });

    await userEvent.clear(cancel);
    await userEvent.type(cancel, "discard.ts{Escape}");
    await expect(canvas.getByText("app.ts")).toBeVisible();
    await expect(
      canvas.queryByRole("textbox", { name: "Filename" }),
    ).not.toBeInTheDocument();
    await expect(edit).toHaveFocus();
  },
};

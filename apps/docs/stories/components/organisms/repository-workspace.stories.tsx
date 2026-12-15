import { expect, userEvent, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import {
  RepositoryPlaceholder,
  RepositoryWorkspace,
} from "~/components/organisms/repository-workspace";
import preview from "../../../.storybook/preview";

const longFilename = "generated-configuration-with-a-long-name.ts";
const longPath = `apps/web/src/components/generated/preview/configuration/${longFilename}`;

const pathInHeader = (preview: HTMLElement) => {
  const path = preview.parentElement?.querySelector(
    '[data-slot="code-surface-header"] code',
  );

  if (!path) throw new Error("Expected the file path in the preview header");

  return path;
};

/** Select a generated file in the tree to read its source and full path in the preview. */
const meta = preview.meta({
  id: "recipe-builder-generatedrepository",
  title: "organisms/RepositoryWorkspace",
  component: RepositoryWorkspace,
  argTypes: { placeholder: { control: false } },
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        narrow: MINIMAL_VIEWPORTS.mobile1,
        mobile: MINIMAL_VIEWPORTS.mobile2,
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
  },
  args: {
    highlightedFolder: "apps/web/src",
    files: [
      {
        path: "README.md",
        contents:
          "# my-effect-app\n\nInstall the dependencies with bun install.\n",
      },
      {
        path: "apps/web/src/app.tsx",
        contents: "export const App = () => <main>Hello, Effect!</main>;\n",
      },
      {
        path: "package.json",
        contents: '{ "name": "my-effect-app", "workspaces": ["apps/*"] }\n',
      },
      {
        path: "apps/web/src/components/generated/preview/configuration/generated-configuration-with-a-long-name.ts",
        contents: "export const config = 1;\n",
      },
    ],
    changes: [
      { path: "apps/web/src/app.tsx", status: "Added" },
      { path: "README.md", status: "Changed" },
      {
        path: "apps/web/src/components/generated/preview/configuration/generated-configuration-with-a-long-name.ts",
        status: "Added",
      },
    ],
  },
});

/** Follow the guided tree and read the selected file's full path. */
export const Default = meta.story({
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: /Generated repository/,
    });

    await expect(trigger).toHaveTextContent("4 files");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const file = canvas.getByRole("treeitem", { name: "app.tsx" });
    await userEvent.click(file);
    await expect(file).toHaveAttribute("aria-selected", "true");
    await expect(file).toHaveAccessibleDescription("Added");

    const preview = canvas.getByRole("region", {
      name: "apps/web/src/app.tsx",
    });

    const path = pathInHeader(preview);

    await expect(path).toBeVisible();
    await expect(path.textContent).toBe("apps/web/src/app.tsx");
    await expect(preview).toHaveTextContent("Hello, Effect!");
  },
});

export const CopyFeedbackFollowsSelection = meta.story({
  globals: { viewport: { value: "desktop", isRotated: false } },
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, canvasElement }) => {
    const user = userEvent.setup({ document: canvasElement.ownerDocument });

    await user.click(canvas.getByRole("button", { name: "Copy file" }));
    await canvas.findByRole("button", { name: "Copy file (copied)" });

    await user.click(canvas.getByRole("treeitem", { name: "app.tsx" }));
    await expect(
      canvas.getByRole("region", { name: "apps/web/src/app.tsx" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Copy file" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Copy file (copied)" }),
    ).not.toBeInTheDocument();
  },
});

/** Opening a file with the keyboard moves focus to its preview. */
export const MobilePreview = meta.story({
  name: "Open a file in the mobile preview",
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    const filesTab = canvas.getByRole("tab", { name: "Files" });
    const previewTab = canvas.getByRole("tab", { name: "Preview" });
    const appFile = canvas.getByRole("treeitem", { name: "app.tsx" });

    appFile.focus();
    await userEvent.keyboard("{Enter}");
    await expect(previewTab).toHaveAttribute("aria-selected", "true");

    const appPreview = canvas.getByRole("region", {
      name: "apps/web/src/app.tsx",
    });

    await expect(appPreview).toHaveTextContent("Hello, Effect!");
    await expect(appPreview).toHaveFocus();

    await userEvent.click(filesTab);

    for (const folder of [
      "components",
      "generated",
      "preview",
      "configuration",
    ])
      await userEvent.click(canvas.getByRole("treeitem", { name: folder }));

    const longFile = canvas.getByRole("treeitem", { name: longFilename });
    longFile.focus();
    await userEvent.keyboard("{Enter}");
    await expect(previewTab).toHaveAttribute("aria-selected", "true");
    const preview = canvas.getByRole("region", { name: longPath });
    await expect(preview).toHaveFocus();
    await expect(preview).toHaveTextContent("export const config = 1;");

    const path = pathInHeader(preview);

    await expect(path).toBeVisible();
    await expect(path.textContent).toBe(longPath);
    await expect(path.scrollWidth).toBe(path.clientWidth);
  },
});

/** Wrap a long line in a 320 px viewport, read its number, and copy the original file. */
export const NarrowFile = meta.story({
  globals: { viewport: { value: "narrow", isRotated: false } },
  args: {
    files: [
      {
        path: "src/config.ts",
        contents: [
          "export const config = {",
          '  runtime: "bun",',
          "  directories: {",
          '    source: "src",',
          '    output: "dist",',
          "  },",
          "  strict: true,",
          "  sourcemap: true,",
          "",
          '  packageName: "configuration-generated-for-a-project-with-a-long-name",',
          "};",
          "",
        ].join("\n"),
      },
    ],
    changes: [],
    highlightedFolder: undefined,
  },
});

export const ShouldWrapAndCopy = NarrowFile.extend({
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas }) => {
    const file = args.files?.[0];

    if (!file) throw new Error("Expected a file to preview");

    const user = userEvent.setup({
      document: canvas.getByRole("tree").ownerDocument,
    });

    await expect(
      canvas.getByRole("button", { name: /Generated repository/ }),
    ).toHaveTextContent(/1 file$/u);

    await user.click(canvas.getByRole("treeitem", { name: "config.ts" }));

    const preview = canvas.getByRole("region", { name: file.path });

    const longLine = within(preview)
      .getByText(/configuration-generated-for-a-project/)
      .closest("[data-line]");

    if (!longLine) throw new Error("Expected the file's long line");

    const wrap = canvas.getByRole("button", { name: "Wrap" });
    const copy = canvas.getByRole("button", { name: "Copy file" });
    await expect(wrap.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44,
    );
    await expect(copy.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44,
    );
    await expect(wrap).toHaveAttribute("aria-pressed", "false");
    await expect(preview.scrollWidth).toBeGreaterThan(preview.clientWidth);
    await expect(getComputedStyle(longLine, "::after").content).toContain(
      "counter(line)",
    );

    const initialHeight = longLine.getBoundingClientRect().height;

    await user.click(wrap);
    await expect(wrap).toHaveAttribute("aria-pressed", "true");
    await expect(preview.scrollWidth).toBe(preview.clientWidth);
    await expect(longLine.getBoundingClientRect().height).toBeGreaterThan(
      initialHeight,
    );

    const lineNumber = getComputedStyle(longLine, "::after");

    await expect(lineNumber.height).toBe(lineNumber.lineHeight);

    await user.click(copy);
    await canvas.findByRole("button", { name: "Copy file (copied)" });
    await expect(
      preview.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(file.contents);
  },
});

/** While the first preview runs, the file count is unknown. */
export const Loading = meta.story({
  args: {
    files: undefined,
    changes: [],
    highlightedFolder: undefined,
    placeholder: (
      <RepositoryPlaceholder busy>
        Generating the repository preview…
      </RepositoryPlaceholder>
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Generated repository/ }),
    ).not.toHaveTextContent("files");
    const status = canvas.getByRole("status");
    await expect(status).toHaveAttribute("aria-busy", "true");
    await expect(status).toHaveTextContent("Generating");
  },
});

/** A completed preview can produce an empty repository. */
export const Empty = meta.story({
  args: {
    files: [],
    changes: [],
    highlightedFolder: undefined,
    placeholder: (
      <RepositoryPlaceholder>
        The preview completed without generating any files.
      </RepositoryPlaceholder>
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Generated repository/ }),
    ).toHaveTextContent("0 files");
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "without generating any files",
    );
    await expect(canvas.queryByRole("tree")).not.toBeInTheDocument();
  },
});

/** Explain what the user needs to finish before generation can start. */
export const IncompleteSelection = meta.story({
  args: {
    files: undefined,
    changes: [],
    highlightedFolder: undefined,
    placeholder: (
      <RepositoryPlaceholder>
        Complete the Selection to generate the repository preview.
      </RepositoryPlaceholder>
    ),
  },
});

/** Keep the error visible in place of the file tree when generation fails. */
export const ErrorState = meta.story({
  name: "Error",
  args: {
    files: undefined,
    changes: [],
    highlightedFolder: undefined,
    placeholder: (
      <RepositoryPlaceholder>
        The repository preview is unavailable. Check the project settings and
        try again.
      </RepositoryPlaceholder>
    ),
  },
});

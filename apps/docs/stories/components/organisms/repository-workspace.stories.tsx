import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { RepositoryWorkspace } from "~/components/organisms/repository-workspace";

const longPath = /generated-configuration-with-a-long-name\.ts$/u;
const removedPath = /removed-legacy-preview-configuration\.ts$/u;

const meta = {
  id: "recipe-builder-generatedrepository",
  title: "organisms/RepositoryWorkspace",
  component: RepositoryWorkspace,
  tags: ["!autodocs"],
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
        path: "apps/web/src/components/generated/preview/repository-latest-changes/generated-configuration-with-a-long-name.ts",
        contents: "export const config = 1;\n",
      },
    ],
    changes: [
      { path: "apps/web/src/app.tsx", status: "Added" },
      { path: "README.md", status: "Changed" },
      {
        path: "apps/web/src/components/generated/preview/repository-latest-changes/generated-configuration-with-a-long-name.ts",
        status: "Added",
      },
      {
        path: "apps/web/src/components/generated/preview/repository-latest-changes/removed-legacy-preview-configuration.ts",
        status: "Removed",
      },
    ],
  },
} satisfies Meta<typeof RepositoryWorkspace>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Inspect the selected file beside the file tree and latest changes. */
export const Default: Story = {
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: /^Latest changes/ });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const changes = within(
      canvas.getByRole("list", { name: "Latest file changes" }),
    );

    await expect(changes.getByText(removedPath)).toBeVisible();
    await expect(
      changes.queryByRole("button", { name: removedPath }),
    ).not.toBeInTheDocument();
    await expect(
      changes.queryByRole("link", { name: removedPath }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      changes.getByRole("button", { name: "apps/web/src/app.tsx" }),
    );
    await expect(
      canvas.getByRole("treeitem", { name: /app\.tsx/ }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      canvas.getByRole("region", { name: "apps/web/src/app.tsx" }),
    ).toHaveTextContent("Hello, Effect!");
  },
};

export const CopyFeedbackFollowsSelection: Story = {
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
};

/** Opening a file with the keyboard moves focus to its preview. */
export const MobilePreview: Story = {
  name: "Open a file in the mobile preview",
  globals: { viewport: { value: "mobile", isRotated: false } },
  play: async ({ canvas }) => {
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
    await userEvent.click(
      canvas.getByRole("button", { name: /^Latest changes/ }),
    );
    const list = canvas.getByRole("list", { name: "Latest file changes" });
    const changes = within(list);

    const shortFile = changes.getByRole("button", {
      name: "apps/web/src/app.tsx",
    });

    const longFile = changes.getByRole("button", { name: longPath });
    const removedFile = changes.getByText(removedPath);
    await expect(longFile.getBoundingClientRect().height).toBeGreaterThan(
      shortFile.getBoundingClientRect().height,
    );
    await expect(removedFile.getBoundingClientRect().height).toBeGreaterThan(
      shortFile.getBoundingClientRect().height,
    );
    await expect(list.scrollWidth).toBe(list.clientWidth);

    longFile.focus();
    await userEvent.keyboard("{Enter}");
    await expect(previewTab).toHaveAttribute("aria-selected", "true");
    await expect(longFile).toHaveFocus();
    await expect(
      canvas.getByRole("region", { name: longPath }),
    ).toHaveTextContent("export const config = 1;");
  },
};

/** Wrap a long line in a 320 px viewport and copy the original file. */
export const NarrowFile: Story = {
  globals: { viewport: { value: "narrow", isRotated: false } },
  args: {
    files: [
      {
        path: "src/config.ts",
        contents: [
          "export const config = {",
          '  packageName: "configuration-generated-for-a-project-with-a-long-name",',
          "",
          '  runtime: "bun",',
          "};",
          "",
        ].join("\n"),
      },
    ],
    changes: [],
    highlightedFolder: undefined,
  },
  play: async ({ args, canvas }) => {
    const file = args.files?.[0];

    if (!file) throw new Error("Expected a file to preview");

    const user = userEvent.setup({
      document: canvas.getByRole("tree").ownerDocument,
    });

    await user.click(canvas.getByRole("treeitem", { name: "config.ts" }));

    const preview = canvas.getByRole("region", { name: file.path });

    const longLine = within(preview)
      .getByText(/configuration-generated-for-a-project/)
      .closest("[data-line]");

    if (!longLine) throw new Error("Expected the file's long line");

    const wrap = canvas.getByRole("button", { name: "Wrap" });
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

    await user.click(canvas.getByRole("button", { name: "Copy file" }));
    await canvas.findByRole("button", { name: "Copy file (copied)" });
    await expect(
      preview.ownerDocument.defaultView?.navigator.clipboard.readText(),
    ).resolves.toBe(file.contents);
  },
};

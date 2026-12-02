import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "~/components/atoms/resizable";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "~/components/atoms/tabs";
import {
  GeneratedRepository,
  LatestFileChanges,
  RepositoryFilePreview,
  useRepositoryFiles,
} from "~/components/recipe-builder/generated-repository";
import { RepositoryFileTree } from "~/components/recipe-builder/repository-file-tree";
import type {
  FileChange,
  Files,
} from "~/components/recipe-builder/repository-files";
import { generatedFiles } from "../../../test/components/recipe-builder/builder-story-fixture";
import renderSources from "./generated-repository.stories.tsx?story-renders";

type StoryArgs = {
  files: Files;
  changes: ReadonlyArray<FileChange>;
  activeFolder: string;
};

const meta = {
  title: "recipe-builder/GeneratedRepository",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    viewport: {
      options: {
        mobile: MINIMAL_VIEWPORTS.mobile2,
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
  },
  args: {
    activeFolder: "apps/web/src",
    files: generatedFiles,
    changes: [
      { path: "apps/web/src/app.tsx", status: "Added" },
      { path: "README.md", status: "Changed" },
    ],
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<StoryArgs>;

/** Inspect the selected file beside the file tree and latest changes. */
export const Default: Story = {
  globals: { viewport: { value: "desktop", isRotated: false } },
  parameters: { docs: { source: { code: renderSources["RenderDesktop"] } } },
  render: function RenderDesktop({ activeFolder, files, changes }) {
    const { activeFile, tree, selectFile, highlightedSource } =
      useRepositoryFiles(files, changes);
    return (
      <GeneratedRepository fileCount={files.length}>
        <LatestFileChanges changes={changes} onSelect={selectFile} />
        <div className="h-[max(10rem,calc(100dvh-18rem))]">
          <ResizablePanelGroup orientation="horizontal">
            <ResizablePanel defaultSize="25%" minSize="18%">
              <div className="flex h-full min-h-0 flex-col">
                <div className="shrink-0 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                  Files
                </div>
                <RepositoryFileTree
                  activeFolder={activeFolder}
                  activeFile={activeFile}
                  nodes={tree}
                  onSelect={selectFile}
                />
              </div>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="75%" minSize="35%">
              <RepositoryFilePreview
                activeFile={activeFile}
                highlightedSource={highlightedSource}
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      </GeneratedRepository>
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByText("Latest changes", { exact: true }));
    await userEvent.click(
      canvas.getByRole("button", { name: "apps/web/src/app.tsx" }),
    );
    await expect(
      canvas.getByRole("treeitem", { name: /app\.tsx/ }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      canvas.getByRole("region", { name: "apps/web/src/app.tsx" }),
    ).toHaveTextContent("Hello, Effect!");
  },
};

/** Selecting a file switches the mobile repository to its Preview tab. */
export const MobilePreview: Story = {
  name: "Open a file in the mobile preview",
  globals: { viewport: { value: "mobile", isRotated: false } },
  parameters: { docs: { source: { code: renderSources["RenderMobile"] } } },
  render: function RenderMobile({ activeFolder, files, changes }) {
    const [mobilePane, setMobilePane] = useState("files");
    const { activeFile, tree, selectFile, highlightedSource } =
      useRepositoryFiles(files, changes);
    const openPreview = (path: string) => {
      selectFile(path);
      setMobilePane("preview");
    };

    return (
      <GeneratedRepository fileCount={files.length}>
        <LatestFileChanges changes={changes} onSelect={openPreview} />
        <Tabs value={mobilePane} onValueChange={setMobilePane}>
          <TabsList className="w-full" aria-label="Repository view">
            <TabsTrigger value="files">Files</TabsTrigger>
            <TabsTrigger value="preview">Preview</TabsTrigger>
          </TabsList>
          <TabsContent
            value="files"
            keepMounted
            className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
          >
            <RepositoryFileTree
              activeFolder={activeFolder}
              activeFile={activeFile}
              nodes={tree}
              onSelect={openPreview}
            />
          </TabsContent>
          <TabsContent
            value="preview"
            keepMounted
            className="flex h-[60vh] min-h-80 max-h-120 flex-col overflow-hidden"
          >
            <RepositoryFilePreview
              activeFile={activeFile}
              highlightedSource={highlightedSource}
            />
          </TabsContent>
        </Tabs>
      </GeneratedRepository>
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("treeitem", { name: /app\.tsx/ }));
    await expect(canvas.getByRole("tab", { name: "Preview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const preview = within(canvas.getByRole("tabpanel", { name: "Preview" }));
    await expect(
      preview.getByRole("region", { name: "apps/web/src/app.tsx" }),
    ).toHaveTextContent("Hello, Effect!");
  },
};

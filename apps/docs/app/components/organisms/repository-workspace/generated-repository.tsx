"use client";

import { FileCode2 } from "lucide-react";
import { Fragment, type ReactNode, type Ref } from "react";
import {
  CodeSurface,
  CodeSurfaceHeader,
} from "~/components/atoms/code-surface";
import { CopyButton } from "~/components/atoms/copy-button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { Toggle } from "~/components/atoms/toggle";
import type { HighlightedSource } from "~/lib/syntax-highlighter";

export const GeneratedRepository = ({
  fileCount,
  children,
}: {
  readonly fileCount?: number | undefined;
  readonly children: ReactNode;
}) => (
  <DisclosurePanel defaultOpen>
    <DisclosurePanelTrigger
      metaLayout="stack-when-narrow"
      meta={
        fileCount !== undefined && (
          <DisclosurePanelMeta>
            {fileCount} {fileCount === 1 ? "file" : "files"}
          </DisclosurePanelMeta>
        )
      }
    >
      Generated repository
    </DisclosurePanelTrigger>
    <DisclosurePanelContent keepMounted>{children}</DisclosurePanelContent>
  </DisclosurePanel>
);

type RepositoryFilePreviewProps = {
  readonly activeFile: string;
  readonly source: string;
  readonly highlightedSource: HighlightedSource;
  readonly wrap: boolean;
  readonly onWrapChange: (wrap: boolean) => void;
  codeRef?: Ref<HTMLPreElement>;
  headerRef?: Ref<HTMLDivElement>;
};

export const RepositoryFilePreview = ({
  activeFile,
  source,
  highlightedSource,
  wrap,
  onWrapChange,
  codeRef,
  headerRef,
}: RepositoryFilePreviewProps) => {
  const filenameStart = activeFile.lastIndexOf("/") + 1;
  const folders = activeFile.slice(0, filenameStart).matchAll(/[^/]*\//gu);

  return (
    <div className="flex h-full min-w-0 flex-col">
      <CodeSurfaceHeader ref={headerRef}>
        <div
          className="flex min-w-0 max-w-full flex-auto items-start gap-2 lg:max-h-[3lh] lg:overflow-y-auto"
          role="region"
          aria-label="File path"
          tabIndex={0}
        >
          <FileCode2
            className="mt-0.5 hidden size-4 shrink-0 text-muted-foreground lg:block"
            aria-hidden="true"
          />
          <code className="min-w-0 wrap-anywhere text-muted-foreground">
            {Array.from(folders, (folder) => (
              <Fragment key={folder.index}>
                {folder[0]}
                <wbr />
              </Fragment>
            ))}
            <span className="font-semibold text-foreground">
              {activeFile.slice(filenameStart)}
            </span>
          </code>
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <Toggle size="sm" pressed={wrap} onPressedChange={onWrapChange}>
            Wrap
          </Toggle>
          <CopyButton
            key={`${activeFile}\0${source}`}
            label="Copy file"
            getValue={() => source}
          />
        </div>
      </CodeSurfaceHeader>
      <CodeSurface
        ref={codeRef}
        variant="pane"
        className="min-h-0 flex-1"
        role="region"
        aria-label={activeFile}
        tabIndex={0}
        highlightedSource={highlightedSource}
        lineNumbers
        wrap={wrap}
      />
    </div>
  );
};

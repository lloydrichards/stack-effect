"use client";

import { FileCode2 } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { Button } from "~/components/atoms/button";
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
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import { Toggle } from "~/components/atoms/toggle";
import type { HighlightedSource } from "~/lib/syntax-highlighter";
import type { FileChange } from "./repository-files";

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

export const LatestFileChanges = ({
  changes,
  onSelect,
}: {
  changes: ReadonlyArray<FileChange>;
  onSelect?: (path: string) => void;
}) => {
  if (!changes.length) return null;

  const changeSummary = (["Added", "Changed", "Removed"] as const)
    .flatMap((status) => {
      const count = changes.filter((change) => change.status === status).length;

      return count ? [`${count} ${status.toLowerCase()}`] : [];
    })
    .join(" · ");

  return (
    <div className="border-b">
      <DisclosurePanel variant="flush">
        <DisclosurePanelTrigger
          density="compact"
          headingLevel="h3"
          meta={
            <DisclosurePanelMeta aria-live="polite">
              {changeSummary}
            </DisclosurePanelMeta>
          }
        >
          Latest changes
        </DisclosurePanelTrigger>
        <DisclosurePanelContent>
          <ul
            aria-label="Latest file changes"
            className="max-h-48 overflow-auto px-3 py-1 text-xs"
          >
            {changes.map(({ path, status }) => (
              <li key={path} className="flex items-baseline gap-2 py-1">
                <InlineMetadata variant="text" className="w-14 shrink-0">
                  {status}
                </InlineMetadata>
                {status === "Removed" || !onSelect ? (
                  <InlineMetadata>
                    <code className="min-w-0 whitespace-normal wrap-anywhere">
                      {path}
                    </code>
                  </InlineMetadata>
                ) : (
                  <Button
                    type="button"
                    variant="link"
                    size="inline"
                    onClick={() => onSelect(path)}
                  >
                    <code className="wrap-anywhere">{path}</code>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </DisclosurePanelContent>
      </DisclosurePanel>
    </div>
  );
};

type RepositoryFilePreviewProps = {
  readonly activeFile: string;
  readonly source: string;
  readonly highlightedSource: HighlightedSource;
  readonly wrap: boolean;
  readonly onWrapChange: (wrap: boolean) => void;
  codeRef?: Ref<HTMLPreElement>;
};

export const RepositoryFilePreview = ({
  activeFile,
  source,
  highlightedSource,
  wrap,
  onWrapChange,
  codeRef,
}: RepositoryFilePreviewProps) => {
  const filename = activeFile.split("/").at(-1);

  return (
    <div className="flex h-full min-w-0 flex-col">
      <CodeSurfaceHeader>
        <FileCode2 data-icon="inline-start" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate" title={activeFile}>
          {filename}
        </span>
        <Toggle size="sm" pressed={wrap} onPressedChange={onWrapChange}>
          Wrap
        </Toggle>
        <CopyButton
          key={`${activeFile}\0${source}`}
          label="Copy file"
          getValue={() => source}
        />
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

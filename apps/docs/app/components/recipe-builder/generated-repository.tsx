"use client";

import { FileCode2 } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Button } from "~/components/atoms/button";
import {
  CodeSurface,
  CodeSurfaceHeader,
} from "~/components/atoms/code-surface";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import { cn } from "~/lib/utils";
import type { HighlightedSource } from "../../lib/syntax-highlighter";
import { fileTree, type Files, type FileChange } from "./repository-files";
import { useHighlightedSource } from "./use-highlighted-source";

export const GeneratedRepository = ({
  fileCount,
  children,
}: {
  readonly fileCount?: number | undefined;
  readonly children: ReactNode;
}) => (
  <DisclosurePanel defaultOpen>
    <DisclosurePanelTrigger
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

export const useRepositoryFiles = (
  files: Files,
  changes: ReadonlyArray<FileChange>,
) => {
  const [selectedFile, selectFile] = useState("");

  const file =
    files.find(({ path }) => path === selectedFile) ??
    files.find(({ path }) => path === "README.md") ??
    files.find(({ path }) => path === "stack.effect.json") ??
    files[0];

  const activeFile = file?.path ?? "";

  const tree = useMemo(
    () =>
      fileTree(
        files.map(({ path }) => path),
        changes,
      ),
    [files, changes],
  );

  const highlightedSource = useHighlightedSource(
    activeFile,
    file?.contents ?? "// Select a file to inspect its generated contents",
  );

  return { activeFile, tree, selectFile, highlightedSource };
};

type RepositoryFilePreviewProps = {
  readonly activeFile: string;
  readonly highlightedSource: HighlightedSource;
};

export const RepositoryFilePreview = ({
  activeFile,
  highlightedSource,
}: RepositoryFilePreviewProps) => {
  const labelId = useId();

  return (
    <div className="flex h-full min-w-0 flex-col">
      <CodeSurfaceHeader id={labelId}>
        <FileCode2 data-icon="inline-start" aria-hidden="true" />
        <span className="truncate" title={activeFile}>
          {activeFile || "No file selected"}
        </span>
      </CodeSurfaceHeader>
      <CodeSurface
        variant="pane"
        className="min-h-0 flex-1"
        role="region"
        aria-labelledby={labelId}
        tabIndex={0}
      >
        <code>
          <HighlightedSourceCode source={highlightedSource} />
        </code>
      </CodeSurface>
    </div>
  );
};

const HighlightedSourceCode = ({
  source,
}: {
  readonly source: HighlightedSource;
}) => {
  return source.map((line, lineIndex) => (
    // oxlint-disable-next-line react/no-array-index-key -- The read-only file preview identifies lines by position.
    <span key={lineIndex} className="block min-h-6">
      {line.map((token, tokenIndex) => (
        <span
          // oxlint-disable-next-line react/no-array-index-key -- Tokens with identical text can appear at different positions in a line.
          key={`${tokenIndex}-${token.content.slice(0, 8)}`}
          className={cn(
            "text-(--shiki-light) dark:text-(--shiki-dark)",
            fontStyleClass(token.fontStyle),
          )}
          style={{ "--shiki-light": token.light, "--shiki-dark": token.dark }}
        >
          {token.content}
        </span>
      ))}
    </span>
  ));
};

// Shiki font style bit flags: 1 italic, 2 bold, 4 underline.
const fontStyleClass = (fontStyle = 0) =>
  cn(
    fontStyle & 1 && "italic",
    fontStyle & 2 && "font-bold",
    fontStyle & 4 && "underline",
  );

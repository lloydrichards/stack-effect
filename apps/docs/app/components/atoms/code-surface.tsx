import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import type { HighlightedSource } from "~/lib/syntax-highlighter";
import { cn } from "~/lib/utils";

const block =
  "overflow-x-auto p-4 font-mono text-sm text-code-block-foreground";

const codeSurfaceVariants = cva(
  [
    "data-[wrap]:whitespace-pre-wrap data-[wrap]:wrap-anywhere",
    "[&>:is([data-line-numbers]>code,code[data-line-numbers])]:[counter-reset:line]",
    "[&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:relative [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:ms-[var(--code-line-indent,5ch)] [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:[counter-increment:line]",
    "[&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:absolute [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:inset-bs-0 [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:end-[calc(100%+1ch)]",
    "[&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:[padding-block-start:inherit] [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:text-muted-foreground [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:select-none [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:whitespace-nowrap [&>:is([data-line-numbers]>code,code[data-line-numbers])>[data-line]]:after:content-[counter(line)_/_'']",
  ],
  {
    variants: {
      variant: {
        default: [
          block,
          "rounded-sm border border-code-block-border bg-code-block",
        ],
        embedded: block,
        pane: "overflow-auto p-3 font-terminal text-xs leading-6",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

// Shiki font style bit flags: 1 italic, 2 bold, 4 underline.
const fontStyleClass = (fontStyle = 0) =>
  cn(
    fontStyle & 1 && "italic",
    fontStyle & 2 && "font-bold",
    fontStyle & 4 && "underline",
  );

const HighlightedCode = ({ source }: { source: HighlightedSource }) => (
  <code>
    {source.map((line, lineIndex) => (
      // oxlint-disable-next-line react/no-array-index-key -- Read-only code lines are identified by position.
      <span key={lineIndex} data-line="" className="block min-h-lh">
        {line.map((token, tokenIndex) => (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- Tokens can contain identical text on the same line.
            key={tokenIndex}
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
    ))}
  </code>
);

type CodeSurfaceProps = ComponentProps<"pre"> &
  VariantProps<typeof codeSurfaceVariants> & {
    highlightedSource?: HighlightedSource;
    lineNumbers?: boolean;
    wrap?: boolean;
  };

export const CodeSurface = ({
  children,
  className,
  highlightedSource,
  lineNumbers,
  variant,
  wrap,
  style,
  ...props
}: CodeSurfaceProps) => (
  <pre
    data-slot="code-surface"
    data-line-numbers={lineNumbers ? "" : undefined}
    data-wrap={wrap ? "" : undefined}
    className={cn(codeSurfaceVariants({ variant }), className)}
    style={
      variant === "pane" && lineNumbers && highlightedSource
        ? {
            ...style,
            "--code-line-indent": `${Math.max(2, String(highlightedSource.length).length) + 2}ch`,
          }
        : style
    }
    {...props}
  >
    {highlightedSource ? (
      <HighlightedCode source={highlightedSource} />
    ) : (
      children
    )}
  </pre>
);

export const CodeSurfaceHeader = ({
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    data-slot="code-surface-header"
    className={cn(
      "flex min-h-12 min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 font-mono text-xs",
      className,
    )}
    {...props}
  />
);

export const CodeSurfaceFooter = ({
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    data-slot="code-surface-footer"
    className={cn(
      "flex flex-wrap items-center justify-between gap-1 rounded-b-sm border-t bg-background p-2",
      className,
    )}
    {...props}
  />
);

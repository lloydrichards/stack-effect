import type React from "react";
import type { ComponentPropsWithoutRef } from "react";
import { Link } from "react-router";
import { AnsiTerminal } from "~/components/atoms/ansi-terminal";
import { Mermaid } from "~/components/atoms/mermaid";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "~/components/molecules/code-block";
import { BuilderCommand } from "~/components/organisms/builder-command";
import { ExplorerSelection } from "~/components/organisms/explorer-selection";
import {
  typefaceAnchor,
  typefaceBody,
  typefaceHeading1,
  typefaceHeading2,
  typefaceHeading3,
  typefaceHeading4,
  typefaceHeading5,
  typefaceHeading6,
} from "~/components/tokens/typeface";
import { cn } from "~/lib/utils";

export const proseComponents = {
  BuilderCommand,
  ExplorerSelection,
  h1: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h1
      className={cn(
        typefaceHeading1(),
        "mt-2 scroll-m-20 wrap-anywhere",
        className,
      )}
      {...props}
    />
  ),
  h2: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h2
      className={cn(
        typefaceHeading2(),
        "mt-12 scroll-m-20 wrap-anywhere first:mt-0",
        className,
      )}
      {...props}
    />
  ),
  h3: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3
      className={cn(
        typefaceHeading3(),
        "mt-8 scroll-m-20 wrap-anywhere",
        className,
      )}
      {...props}
    />
  ),
  h4: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h4
      className={cn(
        typefaceHeading4(),
        "mt-8 scroll-m-20 wrap-anywhere",
        className,
      )}
      {...props}
    />
  ),
  h5: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h5
      className={cn(
        typefaceHeading5(),
        "mt-8 scroll-m-20 wrap-anywhere",
        className,
      )}
      {...props}
    />
  ),
  h6: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h6
      className={cn(
        typefaceHeading6(),
        "mt-8 scroll-m-20 wrap-anywhere",
        className,
      )}
      {...props}
    />
  ),
  p: ({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
    <p
      className={cn(typefaceBody("[&:not(:first-child)]:mt-5"), className)}
      {...props}
    />
  ),
  ul: ({ className, ...props }: React.HTMLAttributes<HTMLUListElement>) => (
    <ul
      className={cn(typefaceBody(), "my-5 ml-6 list-disc", className)}
      {...props}
    />
  ),
  ol: ({ className, ...props }: React.HTMLAttributes<HTMLOListElement>) => (
    <ol
      className={cn(typefaceBody(), "my-5 ml-6 list-decimal", className)}
      {...props}
    />
  ),
  li: ({ className, ...props }: React.HTMLAttributes<HTMLLIElement>) => (
    <li className={cn(typefaceBody(), "mt-2", className)} {...props} />
  ),
  blockquote: ({
    className,
    ...props
  }: React.HTMLAttributes<HTMLQuoteElement>) => (
    <blockquote
      className={cn(
        typefaceBody(),
        "[&>*]:text-muted-foreground mt-5 rounded-md border border-border bg-muted/50 px-5 py-4 italic",
        className,
      )}
      {...props}
    />
  ),
  strong: (props: ComponentPropsWithoutRef<"strong">) => (
    <strong className="font-semibold text-foreground" {...props} />
  ),
  a: ({
    className,
    href,
    children,
    ...props
  }: ComponentPropsWithoutRef<"a">) => {
    if (href?.startsWith("/")) {
      return (
        <Link to={href} className={typefaceAnchor(className)} {...props}>
          {children}
        </Link>
      );
    }

    if (href?.startsWith("#")) {
      return (
        <a href={href} className={typefaceAnchor(className)} {...props}>
          {children}
        </a>
      );
    }

    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={typefaceAnchor(className)}
        {...props}
      >
        {children}
      </a>
    );
  },
  hr: ({ ...props }: React.HTMLAttributes<HTMLHRElement>) => (
    <hr className="my-4 md:my-8" {...props} />
  ),
  table: ({ className, ...props }: React.HTMLAttributes<HTMLTableElement>) => (
    <div
      className="@container my-6 w-full overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      tabIndex={0}
      role="region"
      aria-label="Scrollable table"
    >
      <table
        className={cn(
          "prose-table w-full wrap-anywhere has-[th:nth-child(3)]:min-w-lg",
          className,
        )}
        {...props}
      />
    </div>
  ),
  tr: ({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) => (
    <tr className={cn("m-0 border-t p-0", className)} {...props} />
  ),
  th: ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <th
      className={cn(
        "border px-2 sm:px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right",
        className,
      )}
      {...props}
    />
  ),
  td: ({ className, ...props }: React.HTMLAttributes<HTMLTableCellElement>) => (
    <td
      className={cn(
        "border px-2 sm:px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right",
        className,
      )}
      {...props}
    />
  ),
  pre: (props: React.HTMLAttributes<HTMLPreElement>) => (
    <CodeBlock>
      <CodeBlockContent {...props} />
      <CodeBlockCopyButton />
    </CodeBlock>
  ),
  code: ({ className, ...props }: React.HTMLAttributes<HTMLElement>) => {
    if ("data-theme" in props) {
      return (
        <code
          className={cn(
            // oxlint-disable-next-line shadcn/no-arbitrary-values -- Shiki supplies the token's font and decoration values at compile time.
            "[&_span[style]]:text-(color:--shiki-light) [&_span[style]]:bg-(--shiki-light-bg) [&_span[style]]:[font-style:var(--shiki-light-font-style)] [&_span[style]]:[font-weight:var(--shiki-light-font-weight)] [&_span[style]]:[text-decoration:var(--shiki-light-text-decoration)]",
            // oxlint-disable-next-line shadcn/no-arbitrary-values -- Shiki supplies the dark theme's token values at compile time.
            "dark:[&_span[style]]:text-(color:--shiki-dark) dark:[&_span[style]]:bg-(--shiki-dark-bg) dark:[&_span[style]]:[font-style:var(--shiki-dark-font-style)] dark:[&_span[style]]:[font-weight:var(--shiki-dark-font-weight)] dark:[&_span[style]]:[text-decoration:var(--shiki-dark-text-decoration)]",
            className,
          )}
          {...props}
        />
      );
    }

    return (
      <code
        className={cn(
          // oxlint-disable-next-line shadcn/no-arbitrary-values -- em keeps inline code relative to its heading or paragraph
          "bg-code text-code-foreground border border-code-border rounded-sm px-1.5 py-0.5 font-mono text-[0.875em] break-words",
          className,
        )}
        {...props}
      />
    );
  },
  figure: ({ className, ...props }: React.HTMLAttributes<HTMLElement>) => (
    <figure
      className={cn(
        "my-6 has-[>[data-rehype-pretty-code-title]]:[&_[data-slot=code-block]]:border-t-0",
        className,
      )}
      {...props}
    />
  ),
  img: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    <img className="h-auto w-full" {...props} alt={props.alt ?? ""} />
  ),
  AnsiTerminal,
  Mermaid,
  mermaid: Mermaid,
};

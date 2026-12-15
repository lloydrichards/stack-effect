"use client";

import {
  type ComponentProps,
  type ComponentPropsWithoutRef,
  createContext,
  type RefObject,
  useContext,
  useRef,
} from "react";
import { CodeSurface } from "~/components/atoms/code-surface";
import { CopyButton } from "~/components/atoms/copy-button";
import { cn } from "~/lib/utils";

const CodeBlockContext = createContext<RefObject<HTMLPreElement | null> | null>(
  null,
);

const useCodeBlock = () => {
  const content = useContext(CodeBlockContext);

  if (!content) throw new Error("Wrap code block parts in <CodeBlock>.");

  return content;
};

export const CodeBlock = ({ className, ...props }: ComponentProps<"div">) => {
  const content = useRef<HTMLPreElement>(null);

  return (
    <CodeBlockContext value={content}>
      <div
        data-slot="code-block"
        className={cn(
          "group relative mb-4 rounded-sm border border-code-block-border bg-code-block",
          className,
        )}
        {...props}
      />
    </CodeBlockContext>
  );
};

export const CodeBlockContent = (
  props: ComponentPropsWithoutRef<"pre"> & { wrap?: boolean },
) => <CodeSurface ref={useCodeBlock()} variant="embedded" {...props} />;

/** Copies only the code. Supply a label for an inline action in the footer. */
export const CodeBlockCopyButton = (
  props: Omit<ComponentProps<typeof CopyButton>, "getValue">,
) => {
  const content = useCodeBlock();

  return (
    <CopyButton
      {...props}
      getValue={() => content.current?.textContent ?? ""}
    />
  );
};

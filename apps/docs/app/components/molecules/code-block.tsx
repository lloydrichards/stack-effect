"use client";

import { useCallback, useRef } from "react";
import { CodeSurface } from "~/components/atoms/code-surface";
import { CopyButton } from "~/components/atoms/copy-button";

type CodeBlockProps = {
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLPreElement>;

export const CodeBlock = ({ children, ...props }: CodeBlockProps) => {
  const preRef = useRef<HTMLPreElement>(null);

  const getValue = useCallback(() => {
    if (!preRef.current) return "";

    return preRef.current.textContent ?? "";
  }, []);

  return (
    <div className="group relative mb-4">
      <CodeSurface ref={preRef} {...props}>
        {children}
      </CodeSurface>
      <CopyButton getValue={getValue} />
    </div>
  );
};

import { CodeSurfaceFooter } from "~/components/atoms/code-surface";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "~/components/molecules/code-block";
import { ExampleLink, useExampleText } from "./example-link";

/** The MDX compiler supplies a verified command and matching recipe link. */
export const BuilderCommand = ({
  command,
  href,
}: {
  command: string;
  href: string;
}) => (
  <CodeBlock className="mt-5 first:mt-0">
    <CodeBlockContent wrap>
      <code>{useExampleText(command)}</code>
    </CodeBlockContent>
    <CodeSurfaceFooter>
      <CodeBlockCopyButton label="Copy command" />
      <ExampleLink href={href} destination="Builder" />
    </CodeSurfaceFooter>
  </CodeBlock>
);

import { CodeSurfaceFooter } from "~/components/atoms/code-surface";
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "~/components/molecules/code-block";
import { docsOrigin } from "~/lib/docs-manifest";
import { ExampleLink, useDocsOrigin } from "./example-link";

/** The MDX compiler supplies a verified command and matching recipe link. */
export const BuilderCommand = ({
  command,
  href,
}: {
  command: string;
  href: string;
}) => {
  const origin = useDocsOrigin();

  const previewCatalog =
    command.includes(docsOrigin) &&
    new URL(origin).hostname.endsWith(".vercel.app");

  return (
    <CodeBlock className="mt-5 first:mt-0">
      <CodeBlockContent wrap>
        <code>{command.replaceAll(docsOrigin, origin)}</code>
      </CodeBlockContent>
      {previewCatalog && (
        <p className="m-0 px-3 pb-3 text-sm text-muted-foreground">
          The CLI can’t use your browser’s sign-in. If this preview requires
          sign-in, replace the catalog URL with a public URL before running the
          command.
        </p>
      )}
      <CodeSurfaceFooter>
        <CodeBlockCopyButton label="Copy command" />
        <ExampleLink href={href} destination="Builder" />
      </CodeSurfaceFooter>
    </CodeBlock>
  );
};

import { ArrowUpRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import { buttonVariants } from "~/components/atoms/button";
import { docsOrigin } from "~/lib/docs-manifest";

// Prerender with the public registry, then use the docs host that served the page.
const subscribe = () => () => {};

const useDocsOrigin = () =>
  useSyncExternalStore(
    subscribe,
    () => import.meta.env["VITE_DOCS_ORIGIN"] ?? window.location.origin,
    () => docsOrigin,
  );

export const useExampleText = (command: string) =>
  command.replaceAll(docsOrigin, useDocsOrigin());

export const ExampleLink = ({
  href,
  destination,
}: {
  href: string;
  destination: "Builder" | "Explorer";
}) => {
  const origin = useDocsOrigin();

  return (
    <a
      href={
        new URL(
          href.replaceAll(
            encodeURIComponent(docsOrigin),
            encodeURIComponent(origin),
          ),
          origin,
        ).href
      }
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ size: "sm", className: "ms-auto" })}
    >
      Open in {destination}{" "}
      <ArrowUpRight aria-hidden className="size-4 shrink-0" />
    </a>
  );
};

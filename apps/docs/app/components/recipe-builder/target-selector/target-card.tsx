import { Accordion } from "@base-ui/react/accordion";
import { ChevronDown, CornerDownRight } from "lucide-react";
import { Fragment, useId, type Ref } from "react";
import { Button } from "~/components/atoms/button";
import { FieldError } from "~/components/atoms/field";
import { InlineMetadata } from "~/components/atoms/inline-metadata";

const wrapPath = (path: string) =>
  Array.from(path.matchAll(/[^/]*\/|[^/]+/gu), (segment) => (
    <Fragment key={segment.index}>
      {segment[0]}
      <wbr />
    </Fragment>
  ));

export const TargetCard = ({
  kind,
  title,
  displayName,
  usesDefaultName = false,
  selectedDirectly = false,
  path,
  origin,
  nameError,
  triggerRef,
}: {
  readonly kind: string;
  readonly title: string;
  readonly displayName: string;
  readonly usesDefaultName?: boolean;
  readonly selectedDirectly?: boolean;
  readonly path: string | undefined;
  readonly origin?: string | undefined;
  readonly nameError?: string | undefined;
  readonly triggerRef?: Ref<HTMLButtonElement>;
}) => {
  const id = useId();
  const pathId = `target-path-${id}`;
  const errorId = `target-error-${id}`;
  const originId = `target-origin-${id}`;

  return (
    <div className="relative grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3">
      <span className="col-start-1 row-start-1 font-heading text-base leading-snug font-semibold wrap-anywhere">
        {wrapPath(displayName)}
        {usesDefaultName && " (default)"}
      </span>
      {path && (
        <InlineMetadata id={pathId} className="col-span-full">
          <code className="min-w-0 whitespace-normal wrap-anywhere">
            {wrapPath(path)}
          </code>
        </InlineMetadata>
      )}
      <InlineMetadata className="col-span-full" variant="text">
        {selectedDirectly ? `${title} · Selected directly` : title}
      </InlineMetadata>
      {origin && (
        <InlineMetadata id={originId} className="col-span-full" variant="text">
          <CornerDownRight aria-hidden="true" data-icon="inline-start" />
          <span className="min-w-0">{origin}</span>
        </InlineMetadata>
      )}
      {nameError && (
        <FieldError
          id={errorId}
          role="none"
          className="col-span-full wrap-anywhere"
        >
          {nameError}
        </FieldError>
      )}
      <Accordion.Header className="col-start-2 row-start-1 m-0">
        <Accordion.Trigger
          ref={triggerRef}
          render={<Button variant="row-link" />}
          type="button"
          aria-describedby={
            [path && pathId, origin && originId, nameError && errorId]
              .filter(Boolean)
              .join(" ") || undefined
          }
          aria-label={`Configure modules for ${displayName}, ${kind}`}
        >
          Modules
          <ChevronDown aria-hidden="true" data-icon="inline-end" />
        </Accordion.Trigger>
      </Accordion.Header>
    </div>
  );
};

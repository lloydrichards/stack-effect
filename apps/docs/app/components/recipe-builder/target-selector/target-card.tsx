import { Accordion } from "@base-ui/react/accordion";
import { ChevronDown, CornerDownRight } from "lucide-react";
import { useId, type Ref } from "react";
import { Button } from "~/components/atoms/button";
import { FieldError } from "~/components/atoms/field";
import { InlineMetadata } from "~/components/atoms/inline-metadata";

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
    <div className="relative flex min-h-14 w-full items-center justify-between gap-4 py-3">
      <div className="flex min-w-0 flex-col gap-1 text-left">
        <span className="break-all font-heading text-base font-semibold">
          {displayName}
          {usesDefaultName && " (default)"}
        </span>
        <InlineMetadata variant="text">
          {selectedDirectly ? `${title} · Selected directly` : title}
        </InlineMetadata>
        {path && (
          <InlineMetadata id={pathId}>
            <code className="min-w-0 whitespace-normal wrap-anywhere">
              {path}
            </code>
          </InlineMetadata>
        )}
        {origin && (
          <InlineMetadata id={originId} variant="text">
            <CornerDownRight aria-hidden="true" data-icon="inline-start" />
            {origin}
          </InlineMetadata>
        )}
        {nameError && (
          <FieldError id={errorId} role="none">
            {nameError}
          </FieldError>
        )}
      </div>
      <Accordion.Header className="m-0 shrink-0">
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

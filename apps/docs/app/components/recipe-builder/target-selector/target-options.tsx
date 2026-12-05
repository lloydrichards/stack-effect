import { defaultSupportedRuntimes, TargetIdentity } from "@repo/domain/Catalog";
import type { RuntimeName } from "@repo/domain/StackConfig";
import { Result, Schema, SchemaIssue } from "effect";
import { ChevronRight } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Button } from "~/components/atoms/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/atoms/field";
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import { Input } from "~/components/atoms/input";
import { Label } from "~/components/atoms/label";
import type { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { CatalogSourceBadge } from "../catalog-source-badge";
import { KebabTargetName, type TargetInstance } from "../form";
import { conflictingTargetLocation, nextTargetName } from "./state";

type TargetOption = {
  readonly value: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly source?: string | undefined;
  readonly unavailable?: string | undefined;
  readonly definition?: RecipeBuilderCatalog["targets"][number];
};

type TargetOptionsProps = {
  readonly catalog: RecipeBuilderCatalog | undefined;
  readonly catalogFailed: boolean;
  readonly instances: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>;
  readonly runtime: RuntimeName;
  readonly onAddDatabase?: (() => void) | undefined;
  readonly onAddTarget: (kind: string, name: string) => void;
  readonly onCancel?: (() => void) | undefined;
  readonly onReviewChange?: (reviewing: boolean) => void;
  readonly headingRef?: RefObject<HTMLHeadingElement | null>;
};

const decodeName = Schema.decodeUnknownResult(KebabTargetName);

const formatNameIssues = SchemaIssue.makeFormatterStandardSchemaV1();

const targetOptions = (catalog: RecipeBuilderCatalog, runtime: RuntimeName) => {
  const showSources = catalog.sources.length > 1;

  return catalog.targets.flatMap((definition): TargetOption[] => {
    const { kind, title, source, description, defaultName, visibility } =
      definition;

    if (
      kind === "workspace" ||
      visibility === "internal" ||
      catalog.configuration.databases.some(
        ({ target }) =>
          target.kind === kind &&
          (target.name === "" || target.name === defaultName),
      )
    )
      return [];

    const available = (
      definition.supportedRuntimes ?? defaultSupportedRuntimes
    ).includes(runtime);

    return [
      {
        value: `target:${kind}`,
        title,
        description,
        source: showSources ? source : undefined,
        unavailable: available ? undefined : `Unavailable on ${runtime}.`,
        definition,
      },
    ];
  });
};

const TargetResults = ({
  options,
  idPrefix,
  onChoose,
}: {
  options: ReadonlyArray<TargetOption>;
  idPrefix: string;
  onChoose: (value: string) => void;
}) => (
  <ul className="grid gap-3" aria-label="Target types">
    {options.map((option) => {
      const description = option.unavailable ?? option.description;

      return (
        <li
          key={option.value}
          className="rounded-md bg-card text-card-foreground shadow-xs dark:shadow-none"
        >
          <Button
            id={`${idPrefix}-${option.value}`}
            type="button"
            variant="ghost"
            size="inline"
            className="w-full"
            disabled={option.unavailable !== undefined}
            focusableWhenDisabled
            onClick={() => onChoose(option.value)}
          >
            <span className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3">
              <span className="grid min-w-0 gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold wrap-anywhere">
                    {option.title}
                  </span>
                  <CatalogSourceBadge source={option.source} />
                </span>
                {description && (
                  <FieldDescription render={<span />}>
                    {description}
                  </FieldDescription>
                )}
              </span>
              {!option.unavailable && <ChevronRight aria-hidden="true" />}
            </span>
          </Button>
        </li>
      );
    })}
  </ul>
);

const TargetReview = ({
  id,
  selected,
  definitions,
  instances,
  reviewHeading,
  onCancel,
  onConfirm,
  onReviewChange,
}: {
  id: string;
  selected: TargetOption;
  definitions: RecipeBuilderCatalog["targets"];
  instances: TargetOptionsProps["instances"];
  reviewHeading: RefObject<HTMLHeadingElement | null>;
  onCancel: () => void;
  onConfirm: (identity: TargetIdentity | undefined) => void;
  onReviewChange: TargetOptionsProps["onReviewChange"];
}) => {
  const [name, setName] = useState("");
  const { definition } = selected;

  useLayoutEffect(() => {
    onReviewChange?.(true);

    return () => onReviewChange?.(false);
  }, [onReviewChange]);

  const defaultName = definition
    ? nextTargetName(definition, instances, definitions)
    : "";

  const decoded = decodeName(name || defaultName);

  const identity =
    definition && Result.isSuccess(decoded)
      ? new TargetIdentity({ kind: definition.kind, name: decoded.success })
      : undefined;

  const conflict =
    definition && identity && name
      ? conflictingTargetLocation(identity, definition, instances, definitions)
      : undefined;

  const errors = !definition
    ? []
    : Result.isFailure(decoded)
      ? [...formatNameIssues(decoded.failure.issue).issues]
      : conflict
        ? [
            {
              message: `This name conflicts with the target at ${conflict.path}.`,
            },
          ]
        : [];

  const path = identity?.toPath(definition?.defaultName, definition?.placement);

  return (
    <form
      className="space-y-4 rounded-md bg-card p-5 text-card-foreground shadow-xs dark:shadow-none"
      aria-labelledby={`${id}-heading`}
      onSubmit={(event) => {
        event.preventDefault();

        if (!definition || (identity && !errors.length)) onConfirm(identity);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id={`${id}-heading`}
          ref={reviewHeading}
          tabIndex={-1}
          className="scroll-mt-20 font-heading text-xl font-semibold wrap-anywhere focus:outline-none"
        >
          {selected.title}
        </h2>
        <CatalogSourceBadge source={selected.source} />
      </div>
      {selected.description && (
        <FieldDescription>{selected.description}</FieldDescription>
      )}
      {definition && (
        <Field data-invalid={errors.length > 0}>
          <FieldLabel htmlFor={`${id}-name`}>Target name (optional)</FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            placeholder="e.g. team/api"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={errors.length > 0}
            aria-describedby={
              errors.length ? `${id}-hint ${id}-error` : `${id}-hint`
            }
            onChange={(event) => setName(event.target.value)}
          />
          <FieldDescription id={`${id}-hint`}>
            Leave blank for the default folder. Use / to nest folders.
          </FieldDescription>
          <FieldError id={`${id}-error`} errors={errors} />
        </Field>
      )}
      {path && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm font-medium">Folder</span>
          <InlineMetadata aria-live="polite">
            <code className="min-w-0 wrap-anywhere whitespace-normal">
              {path}
            </code>
          </InlineMetadata>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="lg"
          className="min-w-0 max-w-full"
          disabled={errors.length > 0}
        >
          <span className="truncate">Add {selected.title}</span>
        </Button>
      </div>
    </form>
  );
};

export const AddTargetPicker = ({
  catalog,
  catalogFailed,
  instances,
  runtime,
  onAddDatabase,
  onAddTarget,
  onCancel,
  onReviewChange,
  headingRef,
}: TargetOptionsProps) => {
  const id = useId();
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const searchHeading = headingRef ?? ownHeading;
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState<string>();

  const options =
    catalog && !catalogFailed ? targetOptions(catalog, runtime) : [];

  if (onAddDatabase && catalog && !catalogFailed) {
    options.unshift({
      value: "database-provider",
      title: "Database",
      description: "Choose a database provider after adding this target.",
    });
  }

  const selected = options.find(
    (option) => option.value === value && !option.unavailable,
  );

  const choose = (next: string) => {
    setValue(next);
    requestAnimationFrame(() => reviewHeading.current?.focus());
  };

  const cancelReview = () => {
    setValue(undefined);
    requestAnimationFrame(() => {
      const result = document.getElementById(`${id}-${value}`);
      (result ?? searchHeading.current)?.focus();
    });
  };

  if (catalog && selected) {
    return (
      <TargetReview
        key={selected.value}
        id={id}
        selected={selected}
        definitions={catalog.targets}
        instances={instances}
        reviewHeading={reviewHeading}
        onCancel={cancelReview}
        onReviewChange={onReviewChange}
        onConfirm={(identity) => {
          if (identity) onAddTarget(identity.kind, identity.name);
          else onAddDatabase?.();
        }}
      />
    );
  }

  const terms = query.toLowerCase().trim().split(/\s+/u);

  const results = options.filter(({ title, description, definition }) =>
    terms.every((term) =>
      `${title} ${description ?? ""} ${definition?.source ?? ""}`
        .toLowerCase()
        .includes(term),
    ),
  );

  return (
    <section className="space-y-4" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`${id}-heading`}
          ref={searchHeading}
          tabIndex={-1}
          className="scroll-mt-20 font-heading text-xl font-semibold focus:outline-none"
        >
          Add a target
        </h2>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {!catalogFailed &&
        (!catalog ? (
          <FieldDescription role="status">
            Loading target types…
          </FieldDescription>
        ) : options.length === 0 ? (
          <FieldDescription>
            The selected catalogs have no application targets.
          </FieldDescription>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor={`${id}-search`}>Search targets</Label>
              <Input
                id={`${id}-search`}
                type="search"
                value={query}
                placeholder="Try HTTP API or React"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {results.length ? (
              <TargetResults
                options={results}
                idPrefix={id}
                onChoose={choose}
              />
            ) : (
              <FieldDescription role="status">
                No targets match your search.
              </FieldDescription>
            )}
          </>
        ))}
    </section>
  );
};

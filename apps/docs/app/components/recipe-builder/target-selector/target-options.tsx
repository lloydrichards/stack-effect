import { defaultSupportedRuntimes, TargetIdentity } from "@repo/domain/Catalog";
import type { RuntimeName } from "@repo/domain/StackConfig";
import { useState, type ReactNode } from "react";
import { FieldDescription } from "~/components/atoms/field";
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import {
  RadioGroupChoice,
  RadioGroupChoiceDescription,
  RadioGroupChoiceLabel,
} from "~/components/atoms/radio-group";
import type { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { CatalogSourceBadge } from "../catalog-source-badge";
import type { TargetInstance } from "../form";
import { nextTargetName } from "./state";

type TargetOption = {
  readonly value: string;
  readonly title: string;
  readonly source?: string | undefined;
  readonly description?: string | undefined;
  readonly unavailable?: string | undefined;
};

const databaseOption = "database-provider";
const targetOptionValue = (kind: string) => `target:${kind}`;

type TargetOptionsProps = {
  readonly instances: ReadonlyArray<Pick<TargetInstance, "kind" | "name">>;
  readonly onAddDatabase: (() => void) | undefined;
  readonly onAddTarget: (kind: string) => void;
  readonly targets: RecipeBuilderCatalog["targets"] | undefined;
  readonly catalogFailed: boolean;
  readonly runtime: RuntimeName;
  readonly showCatalogSources: boolean;
  readonly children: (picker: {
    readonly options: ReadonlyArray<TargetOption>;
    readonly value: string | null;
    readonly onValueChange: (value: string | null) => void;
    readonly path: string | undefined;
    readonly canAdd: boolean;
  }) => ReactNode;
};

export const AddTargetPicker = ({
  targets,
  instances,
  onAddTarget,
  onAddDatabase,
  catalogFailed,
  runtime,
  showCatalogSources,
  children,
}: TargetOptionsProps) => {
  const [value, setValue] = useState<string | null>(null);

  if (catalogFailed) return null;

  if (!targets)
    return (
      <FieldDescription role="status" size="sm">
        Loading target types…
      </FieldDescription>
    );

  if (!targets.length && !onAddDatabase)
    return (
      <FieldDescription size="sm">
        The selected catalogs have no application targets.
      </FieldDescription>
    );

  const supportsRuntime = (target: RecipeBuilderCatalog["targets"][number]) =>
    (target.supportedRuntimes ?? defaultSupportedRuntimes).includes(runtime);

  const databaseSelected =
    onAddDatabase !== undefined && value === databaseOption;

  const choice = targets.find(
    (target) =>
      targetOptionValue(target.kind) === value && supportsRuntime(target),
  );

  const path =
    choice &&
    new TargetIdentity({
      kind: choice.kind,
      name: nextTargetName(choice, instances, targets),
    }).toPath(choice.defaultName, choice.placement);

  const options: TargetOption[] = targets.map((target) => {
    const available = supportsRuntime(target);

    return {
      value: targetOptionValue(target.kind),
      title: target.title,
      source: showCatalogSources ? target.source : undefined,
      description: target.description,
      unavailable: available ? undefined : `Unavailable on ${runtime}.`,
    };
  });

  if (onAddDatabase)
    options.unshift({
      value: databaseOption,
      title: "Database",
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();

        if (databaseSelected) onAddDatabase();
        else if (choice) onAddTarget(choice.kind);
      }}
    >
      {children({
        options,
        value: choice || databaseSelected ? value : null,
        onValueChange: setValue,
        path,
        canAdd: choice !== undefined || databaseSelected,
      })}
    </form>
  );
};

export const AddTargetPickerOption = ({ option }: { option: TargetOption }) => {
  const description = option.unavailable ?? option.description;

  return (
    <RadioGroupChoice
      value={option.value}
      disabled={option.unavailable !== undefined}
    >
      <RadioGroupChoiceLabel>
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{option.title}</span>
          <CatalogSourceBadge source={option.source} />
        </span>
      </RadioGroupChoiceLabel>
      {description !== undefined && (
        <RadioGroupChoiceDescription
          reveal={option.unavailable === undefined ? "selected" : "always"}
        >
          {description}
        </RadioGroupChoiceDescription>
      )}
    </RadioGroupChoice>
  );
};

export const AddTargetPathPreview = ({
  path,
}: {
  path: string | undefined;
}) => (
  <InlineMetadata aria-live="polite">
    <code className="min-w-0 break-all whitespace-normal">{path}</code>
  </InlineMetadata>
);

import { defaultSupportedRuntimes, TargetIdentity } from "@repo/domain/Catalog";
import type { RuntimeName } from "@repo/domain/StackConfig";
import { useState, type ReactNode } from "react";
import type { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { CatalogSourceBadge } from "../catalog-source-badge";
import type { TargetInstance } from "../form";
import { nextTargetName } from "./state";

type TargetOption = {
  readonly key: string;
  readonly value: string;
  readonly title: string;
  readonly checked: boolean;
  readonly source?: string | undefined;
  readonly description?: string | undefined;
  readonly unavailable?: string | undefined;
  readonly onSelect: () => void;
};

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
  const [kind, setKind] = useState<string | null>();
  if (catalogFailed) return null;
  if (!targets)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading target types…
      </p>
    );
  if (!targets.length && !onAddDatabase)
    return (
      <p className="text-sm text-muted-foreground">
        The selected catalogs have no application targets.
      </p>
    );
  const supportsRuntime = (target: RecipeBuilderCatalog["targets"][number]) =>
    (target.supportedRuntimes ?? defaultSupportedRuntimes).includes(runtime);
  const databaseSelected = onAddDatabase !== undefined && kind === null;
  const choice = targets.find(
    (target) => target.kind === kind && supportsRuntime(target),
  );
  const path =
    choice &&
    new TargetIdentity({
      kind: choice.kind,
      name: nextTargetName(choice, instances, targets),
    }).toPath(choice.defaultName, choice.placement);
  const options: TargetOption[] = targets.map((target) => {
    const available = supportsRuntime(target);
    const checked = available && target.kind === kind;
    return {
      key: `target:${target.kind}`,
      value: target.kind,
      title: target.title,
      checked,
      source: showCatalogSources ? target.source : undefined,
      description: checked ? target.description : undefined,
      unavailable: available ? undefined : `Unavailable on ${runtime}.`,
      onSelect: () => setKind(target.kind),
    };
  });
  if (onAddDatabase)
    options.unshift({
      key: "database-provider",
      value: "database-provider",
      title: "Database",
      checked: databaseSelected,
      onSelect: () => setKind(null),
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
        path,
        canAdd: choice !== undefined || databaseSelected,
      })}
    </form>
  );
};

export const AddTargetPickerOptions = ({
  children,
}: {
  children: ReactNode;
}) => (
  <fieldset className="divide-y border-y">
    <legend className="sr-only">Target type</legend>
    {children}
  </fieldset>
);

export const AddTargetPickerOption = ({ option }: { option: TargetOption }) => (
  <label className="flex min-h-11 cursor-pointer items-start gap-3 px-2 py-3 text-sm hover:bg-muted/30 has-checked:bg-muted/40">
    <input
      type="radio"
      className="mt-1 accent-primary"
      name="target-kind"
      value={option.value}
      checked={option.checked}
      disabled={option.unavailable !== undefined}
      onChange={option.onSelect}
    />
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-2 font-medium">
        {option.title}
        <CatalogSourceBadge source={option.source} />
      </span>
      {option.unavailable && (
        <span className="mt-1 block text-muted-foreground">
          {option.unavailable}
        </span>
      )}
      {option.description !== undefined && (
        <span className="mt-1 block leading-5 text-muted-foreground">
          {option.description}
        </span>
      )}
    </span>
  </label>
);

export const AddTargetPathPreview = ({
  path,
}: {
  path: string | undefined;
}) => (
  <span
    aria-live="polite"
    className="break-all font-mono text-xs text-muted-foreground"
  >
    {path}
  </span>
);

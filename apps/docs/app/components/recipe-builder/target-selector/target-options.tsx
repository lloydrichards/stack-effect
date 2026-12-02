import { defaultSupportedRuntimes, TargetIdentity } from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/atoms/button";
import { RecipeBuilderCatalog } from "../../../workers/recipe-builder/domain";
import { CatalogSourceBadge } from "../catalog-sources";
import type { TargetInstance } from "../form";
import { useRecipeBuilderFormContext } from "../recipe-builder-context";
import { nextTargetName } from "./state";

type TargetOptionsProps = {
  readonly instances: ReadonlyArray<TargetInstance>;
  readonly onAddDatabase: (() => void) | undefined;
  readonly onAddTarget: (kind: string) => void;
  readonly targets: RecipeBuilderCatalog["targets"] | undefined;
  readonly catalogFailed: boolean;
};

export const AddTargetPicker = ({
  targets,
  instances,
  onAddTarget,
  onAddDatabase,
  catalogFailed,
}: TargetOptionsProps) => {
  const [kind, setKind] = useState<string | null>();
  const form = useRecipeBuilderFormContext();
  const runtime = useSelector(
    form.store,
    (state) => state.values.config.runtime._tag,
  );
  const supportsRuntime = (target: RecipeBuilderCatalog["targets"][number]) =>
    (target.supportedRuntimes ?? defaultSupportedRuntimes).includes(runtime);
  const databaseSelected = onAddDatabase !== undefined && kind === null;
  const choice = targets?.find(
    (target) => target.kind === kind && supportsRuntime(target),
  );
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
  const name = choice && nextTargetName(choice, instances, targets);
  const owner =
    choice &&
    new TargetIdentity({
      kind: choice.kind,
      name: name ?? "",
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
      <fieldset className="divide-y border-y">
        <legend className="sr-only">Target type</legend>
        {onAddDatabase && (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 px-2 py-3 text-sm hover:bg-muted/30 has-checked:bg-muted/40">
            <input
              type="radio"
              className="mt-1 accent-primary"
              name="target-kind"
              value="database-provider"
              checked={databaseSelected}
              onChange={() => setKind(null)}
            />
            <span className="font-medium">Database</span>
          </label>
        )}
        {targets.map((target) => {
          const available = supportsRuntime(target);
          return (
            <label
              key={target.kind}
              className="flex min-h-11 cursor-pointer items-start gap-3 px-2 py-3 text-sm hover:bg-muted/30 has-checked:bg-muted/40"
            >
              <input
                type="radio"
                className="mt-1 accent-primary"
                name="target-kind"
                value={target.kind}
                checked={available && kind === target.kind}
                disabled={!available}
                onChange={() => setKind(target.kind)}
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {target.title}
                  <CatalogSourceBadge source={target.source} />
                </span>
                {!available && (
                  <span className="mt-1 block text-muted-foreground">
                    Unavailable on {runtime}.
                  </span>
                )}
                {available && target.kind === kind && (
                  <span className="mt-1 block leading-5 text-muted-foreground">
                    {target.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!choice && !databaseSelected}>
          <Plus />
          Add target
        </Button>
        <span
          aria-live="polite"
          className="break-all font-mono text-xs text-muted-foreground"
        >
          {owner?.toPath(choice?.defaultName, choice?.placement)}
        </span>
      </div>
    </form>
  );
};

import { LockKeyhole, Square, SquareX } from "lucide-react";
import { FieldGroup, FieldLegend, FieldSet } from "~/components/atoms/field";
import type {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../workers/recipe-builder/domain";
import type {
  SupportConfiguration,
  SupportSelection,
  TargetInstance,
} from "../form";
import { modulesConflict } from "../module-choices";
import { ModuleBranch } from "./module-branch";
import { buildModuleRelationshipNodes } from "./state";

export const TargetModuleTree = ({
  roots,
  modules,
  catalogFailed,
  attached,
  supported,
  catalog,
  moduleOwner,
  requiredModuleIds,
  selected,
  supportSelections,
  onToggleModule,
  onToggleSupportModule,
}: {
  readonly roots: ReadonlyArray<CatalogModule>;
  readonly modules: ReadonlyArray<CatalogModule>;
  readonly catalogFailed: boolean;
  readonly attached: ReadonlyArray<CatalogModule>;
  readonly supported: (module: CatalogModule) => boolean;
  readonly catalog:
    | Pick<RecipeBuilderCatalog, "sources" | "targets" | "targetModules">
    | undefined;
  readonly moduleOwner: Pick<TargetInstance, "kind" | "name">;
  readonly requiredModuleIds: ReadonlySet<string>;
  readonly selected: ReadonlyArray<string>;
  readonly supportSelections: ReadonlyArray<SupportSelection>;
  readonly onToggleModule: (module: CatalogModule) => void;
  readonly onToggleSupportModule: (
    configuration: SupportConfiguration,
    moduleId: string,
  ) => void;
}) => {
  const showCatalogSources = (catalog?.sources.length ?? 0) > 1;
  const getDisabledReason = (module: CatalogModule) => {
    if (!supported(module))
      return {
        reason: `Supported runtimes: ${module.supportedRuntimes?.join(", ")}.`,
      };
    const conflict = attached.find((attachedModule) =>
      modulesConflict(module, attachedModule),
    );
    return conflict
      ? { reason: `Conflicts with ${conflict.title}.`, conflict: true }
      : undefined;
  };
  return roots.length === 0 ? (
    <p className="py-2 text-sm text-muted-foreground">
      No optional modules for this target.
    </p>
  ) : (
    <FieldSet className="gap-1" disabled={catalogFailed}>
      <FieldLegend
        variant="label"
        className="flex w-full flex-wrap items-center justify-between gap-2"
      >
        Modules
        <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <LockKeyhole aria-hidden="true" className="size-3" />
            Included automatically
          </span>
          <span className="inline-flex items-center gap-1">
            <Square aria-hidden="true" className="size-3" />
            Optional
          </span>
          <span className="inline-flex items-center gap-1">
            <SquareX aria-hidden="true" className="size-3" />
            Conflicts
          </span>
        </span>
      </FieldLegend>
      <FieldGroup data-slot="checkbox-group" variant="divided">
        {roots.map((module) => (
          <div key={module.id} className="px-2">
            <ModuleBranch
              module={module}
              modules={modules}
              disabled={catalogFailed}
              getDisabledReason={getDisabledReason}
              selected={selected}
              showCatalogSources={showCatalogSources}
              onToggleModule={onToggleModule}
              onToggleSupportModule={onToggleSupportModule}
              relationships={
                selected.includes(module.id) || requiredModuleIds.has(module.id)
                  ? buildModuleRelationshipNodes(module, moduleOwner, catalog)
                  : []
              }
              supportSelections={supportSelections}
              {...(requiredModuleIds.has(module.id)
                ? { requirement: "required" as const }
                : {})}
            />
          </div>
        ))}
      </FieldGroup>
    </FieldSet>
  );
};

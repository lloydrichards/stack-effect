import type {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../workers/recipe-builder/domain";
import {
  ownerKey,
  type SupportConfiguration,
  type SupportSelection,
} from "../form";
import { modulesConflict } from "../module-choices";
import {
  buildModuleRelationshipNodes,
  supportConfigurationKey,
  type ModuleRelationshipNode,
} from "./state";

export type TargetModuleNode = {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly source?: string | undefined;
  readonly relationship?: {
    readonly target: string;
    readonly requirement: ModuleRelationshipNode["requirement"];
  };
  readonly required: boolean;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly reason?: string | undefined;
  readonly conflict: boolean;
  readonly onToggle: () => void;
  readonly children: ReadonlyArray<TargetModuleNode>;
};

export const buildTargetModuleNodes = ({
  roots,
  modules,
  disabled,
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
  readonly disabled: boolean;
  readonly attached: ReadonlyArray<CatalogModule>;
  readonly supported: (module: CatalogModule) => boolean;
  readonly catalog:
    | Pick<RecipeBuilderCatalog, "sources" | "targets" | "targetModules">
    | undefined;
  readonly moduleOwner: SupportConfiguration["owner"];
  readonly requiredModuleIds: ReadonlySet<string>;
  readonly selected: ReadonlyArray<string>;
  readonly supportSelections: ReadonlyArray<SupportSelection>;
  readonly onToggleModule: (module: CatalogModule) => void;
  readonly onToggleSupportModule: (
    configuration: SupportConfiguration,
    moduleId: string,
  ) => void;
}): ReadonlyArray<TargetModuleNode> => {
  const showCatalogSources = (catalog?.sources.length ?? 0) > 1;
  const selectedIds = new Set(selected);

  const availability = (module: CatalogModule) => {
    if (!supported(module))
      return {
        reason: `Supported runtimes: ${module.supportedRuntimes?.join(", ")}.`,
      };

    const conflict = attached.find((candidate) =>
      modulesConflict(module, candidate),
    );

    return conflict
      ? { reason: `Conflicts with ${conflict.title}.`, conflict: true }
      : undefined;
  };

  const relationshipNode = ({
    owner,
    module,
    requirement,
    configuration,
    children,
  }: ModuleRelationshipNode): TargetModuleNode => {
    const target = ownerKey(owner);
    const required = requirement === "required";

    const selection = configuration
      ? supportSelections.find(
          (entry) =>
            supportConfigurationKey(entry) ===
            supportConfigurationKey(configuration),
        )
      : undefined;

    const checked =
      required || selection?.selected.includes(module.id) === true;

    return {
      key: `${target}#${module.id}`,
      title: module.title,
      description: module.description,
      relationship: { target, requirement },
      required,
      checked,
      disabled: disabled || required || configuration === undefined,
      conflict: false,
      onToggle: () => {
        if (configuration) onToggleSupportModule(configuration, module.id);
      },
      children: checked ? children.map(relationshipNode) : [],
    };
  };

  const moduleNode = (
    module: CatalogModule,
    required: boolean,
    relationships: ReadonlyArray<ModuleRelationshipNode> = [],
  ): TargetModuleNode => {
    const checked = required || selectedIds.has(module.id);
    const unavailable = availability(module);
    const children = [];

    if (checked) {
      for (const child of module.children) {
        const childModule = modules.find(({ id }) => id === child.moduleId);

        if (childModule)
          children.push(
            moduleNode(childModule, child.requirement === "required"),
          );
      }

      children.push(...relationships.map(relationshipNode));
    }

    return {
      key: module.id,
      title: module.title,
      description: module.description,
      source: showCatalogSources ? module.source : undefined,
      required,
      checked,
      disabled: disabled || (!checked && unavailable !== undefined),
      reason: unavailable?.reason,
      conflict: unavailable?.conflict ?? false,
      onToggle: () => onToggleModule(module),
      children,
    };
  };

  return roots.map((module) => {
    const required = requiredModuleIds.has(module.id);

    const relationships =
      required || selectedIds.has(module.id)
        ? buildModuleRelationshipNodes(module, moduleOwner, catalog)
        : [];

    return moduleNode(module, required, relationships);
  });
};

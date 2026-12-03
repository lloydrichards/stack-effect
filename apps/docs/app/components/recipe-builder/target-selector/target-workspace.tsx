import type { RuntimeName } from "@repo/domain/StackConfig";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/atoms/button";
import { RadioGroup } from "~/components/atoms/radio-group";
import { ownerKey, type TargetInstance } from "../form";
import { mcpUiRelationship } from "../mcp-ui-selection";
import { moduleChoiceGroups } from "../module-choices";
import { TargetCard } from "./target-card";
import { ActiveTargetConfiguration } from "./target-configuration";
import {
  AddTargetPathPreview,
  AddTargetPicker,
  AddTargetPickerOption,
} from "./target-options";
import { TargetOverview, TargetOverviewList } from "./target-overview";
import { TargetPanel, TargetPanelContent } from "./target-panel";
import type { useTargetEditor } from "./use-target-editor";

const targetOrigin = (
  target: TargetInstance,
  {
    targets,
    catalog,
    catalogOwnersByTargetId,
  }: ReturnType<typeof useTargetEditor>,
) => {
  const sources = targets.flatMap((source) => {
    if (source.id === target.id) return [];

    const modules = catalog?.targetModules.find(
      ({ owner }) =>
        ownerKey(owner) ===
        ownerKey(catalogOwnersByTargetId.get(source.id) ?? source),
    )?.modules;

    return source.modules.flatMap((id) => {
      const module = modules?.find((candidate) => candidate.id === id);

      const tracked = target.requirements?.some(
        (edge) =>
          edge.sourceTargetId === source.id && edge.sourceModuleId === id,
      );

      const usesTarget =
        module?.implies.some(
          (edge) =>
            edge.targetKind === target.kind &&
            target.modules.includes(edge.moduleId),
        ) &&
        targets.filter((candidate) => candidate.kind === target.kind).length ===
          1;

      return tracked || usesTarget
        ? [`${module?.title ?? id} in ${ownerKey(source)}`]
        : [];
    });
  });

  return sources.length
    ? `${target.addedByDependency ? "Included by" : "Used by"} ${sources.join(", ")}`
    : undefined;
};

const getTargetOrigin = (
  target: Parameters<typeof targetOrigin>[0],
  editor: ReturnType<typeof useTargetEditor>,
  presetName: string | undefined,
) => {
  if (presetName) return `Included by ${presetName}`;
  const requiredBy = editor.requiredBy(target);

  if (requiredBy.length) return `Required by ${requiredBy.join(", ")}`;

  return (
    targetOrigin(target, editor) ??
    (target.addedByDependency ? "Included automatically" : undefined)
  );
};

const PresetTargetMoveAction = ({
  target,
  editor,
}: {
  target: TargetInstance;
  editor: ReturnType<typeof useTargetEditor>;
}) => {
  const path = editor.movePathFor(target);

  return (
    (path !== undefined ||
      (editor.isPresetTarget(target) && editor.nameErrorFor(target))) && (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mb-3"
        onClick={() =>
          path
            ? editor.movePresetTarget(target)
            : editor.openTargetSettings(target.id)
        }
      >
        {path ? `Move to ${path}` : "Change target"}
      </Button>
    )
  );
};

export const TargetWorkspace = ({
  editor,
  runtime,
}: {
  editor: ReturnType<typeof useTargetEditor>;
  runtime: RuntimeName;
}) => {
  const { targets, catalog, activeTarget, selectTarget } = editor;
  const [adding, setAdding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const chooserHeading = useRef<HTMLHeadingElement>(null);
  const showChooser = adding || targets.length === 0;

  const focusHeading = () =>
    requestAnimationFrame(() => heading.current?.focus());

  const showOverview = () => {
    selectTarget(undefined);
    setAdding(false);
    focusHeading();
  };

  const titleOf = (target: TargetInstance) =>
    catalog?.targets.find(({ kind }) => kind === target.kind)?.title ??
    target.kind;

  if (showChooser) {
    return (
      <section className="space-y-4" aria-labelledby="add-target-heading">
        <div className="flex items-center justify-between">
          <h2
            ref={chooserHeading}
            id="add-target-heading"
            tabIndex={-1}
            className="scroll-mt-20 font-heading text-xl font-semibold focus:outline-none"
          >
            Add a target
          </h2>
          {targets.length > 0 && (
            <Button variant="ghost" size="sm" onClick={showOverview}>
              Cancel
            </Button>
          )}
        </div>
        <AddTargetPicker
          targets={catalog?.targets.filter(
            ({ kind, visibility, defaultName }) =>
              kind !== "workspace" &&
              visibility !== "internal" &&
              !catalog.configuration.databases.some(
                ({ target }) =>
                  target.kind === kind &&
                  (target.name === "" || target.name === defaultName),
              ),
          )}
          instances={targets}
          catalogFailed={editor.catalogFailed}
          runtime={runtime}
          showCatalogSources={(catalog?.sources.length ?? 0) > 1}
          onAddDatabase={
            editor.canAddDatabase
              ? () => {
                  editor.addDatabase();
                  setAdding(false);
                  focusHeading();
                }
              : undefined
          }
          onAddTarget={(kind) => {
            if (editor.addTarget(kind)) {
              setAdding(false);
              focusHeading();
            } else showOverview();
          }}
        >
          {({ options, value, onValueChange, path, canAdd }) => (
            <>
              <RadioGroup
                aria-label="Target type"
                name="target-kind"
                layout="list"
                value={value}
                onValueChange={onValueChange}
              >
                {options.map((option) => (
                  <AddTargetPickerOption key={option.value} option={option} />
                ))}
              </RadioGroup>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={!canAdd}>
                  <Plus />
                  Add target
                </Button>
                <AddTargetPathPreview path={path} />
              </div>
            </>
          )}
        </AddTargetPicker>
      </section>
    );
  }

  const sortedTargets = targets
    .map((target) => ({ target, path: editor.targetPathFor(target) }))
    .sort((left, right) => (left.path ?? "").localeCompare(right.path ?? ""));

  return (
    <TargetOverview headingRef={heading}>
      <TargetOverviewList
        selectedTargetId={activeTarget?.id}
        onSelectTarget={selectTarget}
      >
        {sortedTargets.map(({ target, path }) => {
          const name =
            target.name ||
            catalog?.targets.find(({ kind }) => kind === target.kind)
              // oxlint-disable-next-line typescript/prefer-nullish-coalescing -- A blank catalog name falls back to the target kind.
              ?.defaultName ||
            target.kind;

          const framework = mcpUiRelationship(catalog, target)
            ? moduleChoiceGroups(catalog, target).find(
                ({ required }) => required,
              )?.selected
            : undefined;

          const displayName = framework ? `${name} (${framework.title})` : name;
          const expanded = activeTarget?.id === target.id;
          const presetName = editor.presetNameFor(target);
          const origin = getTargetOrigin(target, editor, presetName);
          const nameError = editor.nameErrorFor(target);

          return (
            <TargetPanel key={target.id} id={target.id}>
              <TargetCard
                kind={target.kind}
                title={titleOf(target)}
                displayName={displayName}
                usesDefaultName={!framework && !target.name.trim()}
                selectedDirectly={
                  !presetName &&
                  !target.addedByDependency &&
                  targets.some((item) => item.addedByDependency)
                }
                path={path}
                origin={origin}
                nameError={nameError}
                triggerRef={(element) =>
                  editor.registerTargetButton(target.id, element)
                }
              />
              <PresetTargetMoveAction target={target} editor={editor} />
              <TargetPanelContent>
                {expanded && <ActiveTargetConfiguration editor={editor} />}
              </TargetPanelContent>
            </TargetPanel>
          );
        })}
      </TargetOverviewList>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            selectTarget(undefined);
            setAdding(true);
            requestAnimationFrame(() => chooserHeading.current?.focus());
          }}
        >
          <Plus />
          Add another target
        </Button>
      </div>
    </TargetOverview>
  );
};

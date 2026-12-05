import type { RuntimeName } from "@repo/domain/StackConfig";
import { Result, Schema, SchemaIssue } from "effect";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/atoms/button";
import {
  TargetPanel,
  TargetPanelContent,
} from "~/components/molecules/target-panel";
import { KebabTargetName, ownerKey, type TargetInstance } from "../form";
import { mcpUiRelationship } from "../mcp-ui-selection";
import { moduleChoiceGroups } from "../module-choices";
import { TargetCard } from "./target-card";
import { ActiveTargetConfiguration } from "./target-configuration";
import { AddTargetPicker } from "./target-options";
import { TargetOverview, TargetOverviewList } from "./target-overview";
import type { useTargetEditor } from "./use-target-editor";

const decodeTargetName = Schema.decodeUnknownResult(KebabTargetName);
const formatTargetNameIssues = SchemaIssue.makeFormatterStandardSchemaV1();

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
      <div className="px-4 pb-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            path
              ? editor.movePresetTarget(target)
              : editor.openTargetSettings(target.id)
          }
        >
          {path ? `Move to ${path}` : "Change target"}
        </Button>
      </div>
    )
  );
};

export const TargetWorkspace = ({
  editor,
  runtime,
  onReviewChange,
}: {
  editor: ReturnType<typeof useTargetEditor>;
  runtime: RuntimeName;
  onReviewChange: (reviewing: boolean) => void;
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
      <AddTargetPicker
        catalog={catalog}
        instances={targets}
        catalogFailed={editor.catalogFailed}
        runtime={runtime}
        headingRef={chooserHeading}
        onReviewChange={onReviewChange}
        onCancel={targets.length > 0 ? showOverview : undefined}
        onAddDatabase={
          editor.canAddDatabase
            ? () => {
                editor.addDatabase();
                setAdding(false);
                focusHeading();
              }
            : undefined
        }
        onAddTarget={(kind, name) => {
          if (editor.addTarget(kind, name)) {
            setAdding(false);
            focusHeading();
          } else showOverview();
        }}
      />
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

          const nameResult = decodeTargetName(target.name);

          const nameError = Result.isFailure(nameResult)
            ? formatTargetNameIssues(nameResult.failure.issue).issues[0]
                ?.message
            : editor.nameErrorFor(target);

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
                path={Result.isSuccess(nameResult) ? path : undefined}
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

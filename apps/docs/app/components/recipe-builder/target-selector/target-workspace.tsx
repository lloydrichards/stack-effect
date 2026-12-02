import type { RuntimeName } from "@repo/domain/StackConfig";
import { CornerDownRight, ChevronDown, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/atoms/button";
import { cn } from "~/lib/utils";
import { ownerKey, type TargetInstance } from "../form";
import { mcpUiRelationship } from "../mcp-ui-selection";
import { moduleChoiceGroups } from "../module-choices";
import { ActiveTargetConfiguration } from "./target-configuration";
import { AddTargetPicker } from "./target-options";
import { type useTargetEditor } from "./use-target-editor";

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
  const edit = (target: TargetInstance) => {
    setAdding(false);
    selectTarget(target.id);
  };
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
        />
      </section>
    );
  }
  const sortedTargets = targets
    .map((target) => ({ target, path: editor.targetPathFor(target) }))
    .sort((left, right) => (left.path ?? "").localeCompare(right.path ?? ""));
  return (
    <section aria-labelledby="workspace-targets-heading" className="space-y-4">
      <h2
        id="workspace-targets-heading"
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-20 font-heading text-xl font-semibold tracking-tight focus:outline-none"
      >
        Your targets
      </h2>
      <p className="text-sm text-muted-foreground">
        Add the apps and packages in your project, then open a target to edit
        its modules.
      </p>
      {targets.length > 0 && (
        <ul aria-label="Selected targets" className="divide-y border-y">
          {sortedTargets.map(({ target, path }) => {
            const name =
              target.name ||
              catalog?.targets.find(({ kind }) => kind === target.kind)
                ?.defaultName ||
              target.kind;
            const framework = mcpUiRelationship(catalog, target)
              ? moduleChoiceGroups(catalog, target).find(
                  ({ required }) => required,
                )?.selected
              : undefined;
            const displayName = framework
              ? `${name} (${framework.title})`
              : name;
            const expanded = activeTarget?.id === target.id;
            const presetName = editor.presetNameFor(target);
            const origin = getTargetOrigin(target, editor, presetName);
            const nameError = editor.nameErrorFor(target);
            const pathId = `target-path-${target.id}`;
            const errorId = `target-error-${target.id}`;
            const originId = `target-origin-${target.id}`;
            const identity = (
              <span className="flex min-w-0 flex-col gap-1 text-left">
                <span className="break-all font-heading text-base font-semibold">
                  {displayName}
                  {!framework && !target.name.trim() && " (default)"}
                </span>
                <span className="break-words text-xs text-muted-foreground">
                  {titleOf(target)}
                  {!presetName &&
                    !target.addedByDependency &&
                    targets.some((item) => item.addedByDependency) &&
                    " · Selected directly"}
                </span>
                <code
                  id={pathId}
                  className="break-all text-xs text-muted-foreground"
                >
                  {path}
                </code>
                {origin && (
                  <span
                    id={originId}
                    className="flex items-baseline gap-1.5 text-xs text-muted-foreground"
                  >
                    <CornerDownRight
                      aria-hidden="true"
                      className="size-3 shrink-0 self-start text-primary"
                    />
                    {origin}
                  </span>
                )}
                {nameError && (
                  <span id={errorId} className="text-xs text-destructive">
                    {nameError}
                  </span>
                )}
              </span>
            );
            return (
              <li key={target.id}>
                <button
                  ref={(element) =>
                    editor.registerTargetButton(target.id, element)
                  }
                  type="button"
                  aria-expanded={expanded}
                  aria-describedby={[
                    pathId,
                    origin && originId,
                    nameError && errorId,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={`Configure modules for ${displayName}, ${target.kind}`}
                  onClick={() => (expanded ? showOverview() : edit(target))}
                  className="flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left"
                >
                  {identity}
                  <span className="flex items-center gap-1 text-xs text-primary">
                    Modules
                    <ChevronDown
                      className={cn("size-4", expanded && "rotate-180")}
                    />
                  </span>
                </button>
                <PresetTargetMoveAction target={target} editor={editor} />
                {expanded && (
                  <div className="mb-4 border-l-2 border-primary/40 pl-4">
                    <ActiveTargetConfiguration editor={editor} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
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
    </section>
  );
};

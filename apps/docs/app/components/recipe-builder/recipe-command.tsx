import { BlueprintNode } from "@repo/domain/Blueprint";
import { Runtime } from "@repo/domain/StackConfig";
import { useSelector } from "@tanstack/react-form";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useLocation } from "react-router";
import { Badge } from "~/components/atoms/badge";
import { CommandDock } from "~/components/molecules/command-dock";
import { trackEvent } from "~/lib/analytics";
import { mcpUiPending } from "./mcp-ui-selection";
import { needsDatabaseProvider, needsModuleChoice } from "./module-choices";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
  useRecipeBuilderPreview,
} from "./recipe-builder-context";

export const RecipeCommand = ({
  reviewingTarget,
}: {
  reviewingTarget: boolean;
}) => {
  const form = useRecipeBuilderFormContext();
  const { catalog } = useRecipeBuilderCatalog();
  const { canPreview, previewResult } = useRecipeBuilderPreview();

  const cachedSources =
    catalog?.sources.filter((source) => source.freshness === "cached") ?? [];

  const location = useLocation();
  const preview = Option.getOrUndefined(AsyncResult.value(previewResult));

  const pendingChoice = useSelector(form.store, ({ values }) => {
    if (values.targets.some((target) => needsDatabaseProvider(catalog, target)))
      return "Choose a database provider in Targets & files";

    if (values.targets.some((target) => needsModuleChoice(catalog, target)))
      return "Choose a module for each target in Targets & files";

    if (mcpUiPending(values, catalog))
      return "Complete the MCP UI configuration to generate a command";

    return undefined;
  });

  const commandReady =
    pendingChoice === undefined &&
    canPreview &&
    AsyncResult.isSuccess(previewResult) &&
    !previewResult.waiting;

  const resolvedTargetCount = preview?.blueprint.nodes.filter(
    BlueprintNode.guards.target,
  ).length;

  const command =
    pendingChoice ??
    (!canPreview
      ? "Complete every target configuration to generate a command"
      : AsyncResult.builder(previewResult)
          .onInitialOrWaiting(() => "Generating command…")
          .onSuccess((current) => current.command)
          .onInterrupt(() => "Generating command…")
          .onFailure(() => "Command unavailable until the preview recovers")
          .exhaustive());

  const recipeEventData = () => {
    const { config, targets } = form.store.state.values;

    return {
      selected_target_count: targets.length,
      resolved_target_count: resolvedTargetCount ?? 0,
      selected_module_count: targets.reduce(
        (count, target) => count + target.modules.length,
        0,
      ),
      runtime: config.runtime._tag,
      package_manager: Runtime.guards.node(config.runtime)
        ? config.runtime.packageManager
        : config.runtime._tag,
      file_count: preview?.files.length ?? 0,
    };
  };

  const trackCommandCopy = () =>
    trackEvent("recipe-command-copied", recipeEventData());

  const trackRecipeShare = () => trackEvent("recipe-shared", recipeEventData());

  return (
    <CommandDock
      summary={
        <>
          {commandReady && resolvedTargetCount !== undefined
            ? `${resolvedTargetCount} resolved ${resolvedTargetCount === 1 ? "target" : "targets"}`
            : null}
          {cachedSources.length > 0 ? (
            <Badge variant="destructive" className="ml-2">
              Cached: {cachedSources.map((source) => source.name).join(", ")}
            </Badge>
          ) : null}
        </>
      }
      command={command}
      notice={
        reviewingTarget && commandReady
          ? "Current recipe. Add the target to update the command and files."
          : undefined
      }
      disabled={!commandReady}
      shareUrl={`${location.pathname}${location.search}`}
      onCopySuccess={trackCommandCopy}
      onShareSuccess={trackRecipeShare}
    />
  );
};

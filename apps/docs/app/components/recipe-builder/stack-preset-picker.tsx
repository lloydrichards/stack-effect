import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { useId } from "react";
import { FieldDescription } from "~/components/atoms/field";
import {
  RadioGroup,
  RadioGroupChoice,
  RadioGroupChoiceDescription,
  RadioGroupChoiceLabel,
} from "~/components/atoms/radio-group";
import type { RecipeBuilderFormApi } from "./form";
import { usePresetTargets } from "./preset-targets";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";

const none = "none";
const optionValue = (preset: string) => `preset:${preset}`;

const selectPreset = (
  form: RecipeBuilderFormApi,
  presetIds: ReadonlySet<string>,
  next: string | undefined,
) => {
  const selected = form.store.state.values.developerExperienceModules;

  const removed = new Set(
    selected.filter((id) => presetIds.has(id) && id !== next),
  );

  const retained = selected.filter((id) => !removed.has(id));

  const modules =
    next !== undefined && !retained.includes(next)
      ? [...retained, next]
      : retained;

  batch(() => {
    form.setFieldValue("developerExperienceModules", modules);

    if (removed.size > 0) {
      form.setFieldValue("bindings", (current) =>
        (current ?? []).filter((binding) => !removed.has(binding.moduleId)),
      );
    }
  });
};

const PresetTargets = ({
  title,
  targets,
}: {
  title: string;
  targets: ReturnType<typeof usePresetTargets>[number]["targets"];
}) => {
  const workspaceTargets = targets.filter(
    ({ identity }) => identity.kind === "workspace",
  );

  if (!workspaceTargets.length) return null;

  return (
    <ul
      aria-label={`Targets included by ${title}`}
      className="mb-2 ml-7 space-y-2 border-l pl-3 text-sm"
    >
      {workspaceTargets.map((target) => (
        <li key={target.id}>
          <span className="font-mono font-medium">Workspace</span>
          <FieldDescription size="sm" render={<ul />}>
            {target.modules.map((module) => (
              <li key={module.id}>{module.title}</li>
            ))}
          </FieldDescription>
        </li>
      ))}
    </ul>
  );
};

export const StackPresetPicker = () => {
  const headingId = useId();
  const form = useRecipeBuilderFormContext();
  const { catalog } = useRecipeBuilderCatalog();

  const runtime = useSelector(
    form.store,
    (state) => state.values.config.runtime._tag,
  );

  const selected = useSelector(
    form.store,
    (state) => state.values.developerExperienceModules,
  );

  const included = usePresetTargets();
  const presets = catalog?.configuration.presets ?? [];

  if (!presets.length) return null;

  const active = presets.filter((preset) => selected.includes(preset.value));
  const hasMultiplePresets = active.length > 1;
  const current = active[0];
  const presetIds = new Set(presets.map((preset) => preset.value));

  const value = hasMultiplePresets
    ? null
    : current
      ? optionValue(current.value)
      : none;

  return (
    <section className="space-y-2 pb-4">
      <h3 id={headingId} className="font-heading text-xl font-semibold">
        Stack presets
      </h3>
      {hasMultiplePresets && (
        <FieldDescription role="status">
          This recipe uses multiple presets. Choose a preset or None to replace
          them.
        </FieldDescription>
      )}
      <RadioGroup
        aria-labelledby={headingId}
        layout="list"
        value={value}
        onValueChange={(next) => {
          const preset = presets.find(
            (option) => optionValue(option.value) === next,
          );

          if (next === none || preset)
            selectPreset(form, presetIds, preset?.value);
        }}
      >
        <RadioGroupChoice value={none}>
          <RadioGroupChoiceLabel>None</RadioGroupChoiceLabel>
        </RadioGroupChoice>
        {presets.map((preset) => {
          const compatible = preset.supportedRuntimes.includes(runtime);

          const summary = included.find(
            (item) => item.preset.value === preset.value,
          );

          return (
            <div key={preset.value}>
              <RadioGroupChoice
                value={optionValue(preset.value)}
                disabled={!compatible && !selected.includes(preset.value)}
              >
                <RadioGroupChoiceLabel>{preset.title}</RadioGroupChoiceLabel>
                <RadioGroupChoiceDescription reveal="always">
                  {preset.description}
                  {!compatible && ` Unavailable with ${runtime}.`}
                </RadioGroupChoiceDescription>
              </RadioGroupChoice>
              {summary && (
                <PresetTargets title={preset.title} targets={summary.targets} />
              )}
            </div>
          );
        })}
      </RadioGroup>
    </section>
  );
};

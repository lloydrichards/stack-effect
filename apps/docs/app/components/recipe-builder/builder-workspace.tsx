import { useSelector } from "@tanstack/react-form";
import { batch } from "@tanstack/store";
import { Schema } from "effect";
import { ArrowRight, Check } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { CatalogSourcesPanel } from "./catalog-sources";
import { ProjectName } from "./form";
import { usePresetTargets } from "./preset-targets";
import {
  ProjectSetup,
  ProjectSetupPanels,
  ToolingSummary,
} from "./project-setup";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";
import { RecipeCommand } from "./recipe-command";
import { RepositoryExplorer } from "./repository-explorer";
import { ProjectFields, ToolingFields } from "./stack-configurator";
import { TargetWorkspace } from "./target-selector/target-workspace";
import { useTargetEditor } from "./target-selector/use-target-editor";

const StackPresets = () => {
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
  if (presets.length === 0) return null;

  return (
    <fieldset className="space-y-2 border-b pb-4">
      <legend className="font-heading text-xl font-semibold">
        Stack presets
      </legend>
      {presets.map((preset) => {
        const checked = selected.includes(preset.value);
        const compatible = preset.supportedRuntimes.includes(runtime);
        const targets =
          included
            .find((item) => item.preset.value === preset.value)
            ?.targets.filter(({ identity }) => identity.kind === "workspace") ??
          [];
        return (
          <div key={preset.value}>
            <label className="flex items-start gap-3 py-2">
              <input
                aria-label={preset.title}
                className="mt-1 size-4 accent-primary"
                type="checkbox"
                checked={checked}
                disabled={!compatible && !checked}
                onChange={(event) => {
                  const enabled = event.currentTarget.checked;
                  batch(() => {
                    form.setFieldValue(
                      "developerExperienceModules",
                      (current) =>
                        enabled
                          ? [...current, preset.value]
                          : current.filter((id) => id !== preset.value),
                    );
                    if (!enabled) {
                      form.setFieldValue("bindings", (current) =>
                        (current ?? []).filter(
                          (binding) => binding.moduleId !== preset.value,
                        ),
                      );
                    }
                  });
                }}
              />
              <span>
                <span className="block text-sm font-medium">
                  {preset.title}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {preset.description}
                  {!compatible && ` Unavailable with ${runtime}.`}
                </span>
              </span>
            </label>
            {targets.length > 0 && (
              <ul
                aria-label={`Targets included by ${preset.title}`}
                className="ml-7 space-y-2 border-l pl-3 text-sm"
              >
                {targets.map((target) => (
                  <li key={target.id}>
                    <span className="font-mono font-medium">
                      {target.identity.kind === "workspace"
                        ? "Workspace"
                        : `${target.identity.kind}/${target.identity.name}`}
                    </span>
                    <ul className="text-muted-foreground">
                      {target.modules.map((module) => (
                        <li key={module.id}>{module.title}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </fieldset>
  );
};

const steps = [
  ["project", "Project setup"],
  ["targets", "Targets & files"],
] as const;
type Step = (typeof steps)[number][0];

export const BuilderWorkspace = () => {
  const form = useRecipeBuilderFormContext();
  const config = useSelector(form.store, (state) => state.values.config);
  const { catalog } = useRecipeBuilderCatalog();
  const [chosenStep, setStep] = useState<Step>();
  const [initial] = useState(() => form.store.state.values);
  const step =
    chosenStep ??
    (initial.targets.length > 0 ||
    catalog?.configuration.presets.some(({ value }) =>
      initial.developerExperienceModules.includes(value),
    )
      ? "targets"
      : "project");
  const editor = useTargetEditor();
  const heading = useRef<HTMLHeadingElement>(null);
  const working = step === "targets";
  const canContinue = Schema.is(ProjectName)(config.name);
  const go = (next: Step) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const folder = working ? editor.activeTargetPath : undefined;
  return (
    <div className="space-y-5">
      <nav
        aria-label="Builder steps"
        className="flex flex-wrap gap-x-5 border-b"
      >
        {steps.map(([value, label], index) => (
          <button
            key={value}
            type="button"
            aria-current={step === value ? "step" : undefined}
            disabled={value !== "project" && !canContinue}
            onClick={() => go(value)}
            className="flex min-h-11 items-center gap-2 border-b-2 border-transparent text-sm text-muted-foreground aria-[current=step]:border-primary aria-[current=step]:font-medium aria-[current=step]:text-foreground disabled:opacity-50"
          >
            <span className="font-mono text-xs">{index + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(20rem,0.9fr)_minmax(0,1.3fr)]">
        <section className="min-w-0">
          {working ? (
            <h2
              ref={heading}
              tabIndex={-1}
              className="sr-only scroll-mt-20 focus:outline-none"
            >
              Targets and files
            </h2>
          ) : (
            <ProjectSetup headingRef={heading}>
              <ProjectFields />
              <ProjectSetupPanels>
                <DisclosurePanel defaultOpen>
                  <DisclosurePanelTrigger
                    headingLevel="h3"
                    meta={<ToolingSummary />}
                  >
                    Tooling
                  </DisclosurePanelTrigger>
                  <DisclosurePanelContent>
                    <div className="p-4">
                      <ToolingFields />
                    </div>
                  </DisclosurePanelContent>
                </DisclosurePanel>
                <CatalogSourcesPanel />
              </ProjectSetupPanels>
              <Button
                size="xl"
                className="w-full justify-between"
                disabled={!canContinue}
                onClick={() => go("targets")}
              >
                Next: Explore targets <ArrowRight />
              </Button>
            </ProjectSetup>
          )}
          <div hidden={!working} className="space-y-4">
            <div className="flex items-center justify-between gap-3 border-b pb-2 text-xs">
              <span className="inline-flex min-w-0 items-center gap-2 truncate font-mono text-muted-foreground">
                <Check className="size-4 shrink-0 text-primary" />
                {config.name} · {config.runtime._tag}
              </span>
              <a
                href="#repository-files"
                className="ml-auto inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline lg:hidden"
              >
                View files
              </a>
              <Button size="sm" variant="ghost" onClick={() => go("project")}>
                Edit setup
              </Button>
            </div>
            <StackPresets />
            <TargetWorkspace editor={editor} runtime={config.runtime._tag} />
          </div>
        </section>

        <div
          id="repository-files"
          tabIndex={-1}
          className="min-w-0 scroll-mt-20 lg:sticky lg:top-20"
        >
          <RepositoryExplorer activeFolder={folder} />
        </div>
      </div>
      {working && <RecipeCommand />}
    </div>
  );
};

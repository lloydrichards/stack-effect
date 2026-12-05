import { useSelector } from "@tanstack/react-form";
import { Schema } from "effect";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import { CatalogSourcesPanel } from "./catalog-sources";
import { ProjectName } from "./form";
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
import { SetupSummary } from "./setup-summary";
import { ProjectFields, ToolingFields } from "./stack-configurator";
import { StackPresetPicker } from "./stack-preset-picker";
import { TargetWorkspace } from "./target-selector/target-workspace";
import { useTargetEditor } from "./target-selector/use-target-editor";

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
  const [reviewingTarget, setReviewingTarget] = useState(false);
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
      <nav aria-label="Builder steps">
        <ol className="flex flex-wrap gap-x-5 border-b">
          {steps.map(([value, label], index) => (
            <li key={value}>
              <Button
                type="button"
                variant="step"
                aria-current={step === value ? "step" : undefined}
                disabled={value !== "project" && !canContinue}
                onClick={() => go(value)}
              >
                <span aria-hidden="true" className="font-mono text-xs">
                  {index + 1}
                </span>
                {label}
              </Button>
            </li>
          ))}
        </ol>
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
                <DisclosurePanel variant="flush" defaultOpen>
                  <DisclosurePanelTrigger
                    headingLevel="h3"
                    meta={
                      <DisclosurePanelMeta>
                        <ToolingSummary />
                      </DisclosurePanelMeta>
                    }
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
            <SetupSummary>
              <InlineMetadata>
                <Check data-icon="inline-start" aria-hidden="true" />
                <span className="truncate">{config.name}</span>
                <span aria-hidden="true">·</span>
                <span className="shrink-0">{config.runtime._tag}</span>
              </InlineMetadata>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  id="view-repository-files"
                  href="#repository-files"
                  target="_self"
                  className={buttonVariants({
                    variant: "link",
                    size: "sm",
                    className: "scroll-mt-20 lg:hidden",
                  })}
                >
                  View files
                </a>
                <Button size="sm" variant="ghost" onClick={() => go("project")}>
                  Edit setup
                </Button>
              </div>
            </SetupSummary>
            <StackPresetPicker />
            <TargetWorkspace
              editor={editor}
              runtime={config.runtime._tag}
              onReviewChange={setReviewingTarget}
            />
          </div>
        </section>

        <div
          id="repository-files"
          tabIndex={-1}
          className="min-w-0 scroll-mt-20 lg:sticky lg:top-20"
        >
          {working && (
            <a
              href="#view-repository-files"
              target="_self"
              className={buttonVariants({
                variant: "link",
                size: "sm",
                className: "mb-1 lg:hidden",
              })}
            >
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              Back to targets
            </a>
          )}
          <RepositoryExplorer activeFolder={folder} />
        </div>
      </div>
      {working && <RecipeCommand reviewingTarget={reviewingTarget} />}
    </div>
  );
};

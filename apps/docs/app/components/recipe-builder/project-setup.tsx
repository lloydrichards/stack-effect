import { useSelector } from "@tanstack/react-form";
import { ArrowRight } from "lucide-react";
import type { Ref } from "react";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { CatalogSourcesPanel } from "./catalog-sources";
import { catalogToolDefaults } from "./form";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
} from "./recipe-builder-context";
import { ProjectFields } from "./stack-configurator";

const ToolSettings = () => {
  const form = useRecipeBuilderFormContext();
  const config = useSelector(form.store, (state) => state.values.config);
  const gitEnabled = useSelector(
    form.store,
    (state) => state.values.gitEnabled,
  );
  const extras = useSelector(
    form.store,
    (state) => state.values.developerExperienceModules,
  );
  const { catalog } = useRecipeBuilderCatalog();
  const summary: string[] = [];
  if (catalog) {
    if (catalog.configuration.typescript.length) {
      const typescript =
        config.typescript ??
        catalogToolDefaults(catalog, config.runtime._tag).typescript;
      summary.push(`TS ${typescript}`);
    }
    for (const field of ["monorepo", "lint", "format", "test"] as const) {
      const value = config[field];
      if (value)
        summary.push(
          catalog?.configuration[field].find((option) => option.value === value)
            ?.title ?? value,
        );
    }
    if (gitEnabled && catalog.configuration.git[0])
      summary.push(catalog.configuration.git[0].title);
    summary.push(
      ...(catalog?.configuration.devenv ?? [])
        .filter((choice) => extras.includes(choice.value))
        .map((choice) => choice.title),
    );
  }
  const tools = [...new Set(summary)];
  const remaining = tools.length - 3;
  return (
    <div className="border-y max-sm:[&_header_button]:gap-0.5 max-sm:[&_header_button]:px-2 [&>section]:rounded-none [&>section]:border-0 [&>section+section]:border-t [&>section]:bg-transparent">
      <DisclosurePanel defaultOpen>
        <DisclosurePanelTrigger
          meta={
            <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap font-mono text-xs text-muted-foreground">
              <span className="truncate">{tools.slice(0, 3).join(" · ")}</span>
              {remaining > 0 && (
                <span className="shrink-0">
                  +{remaining}
                  <span className="sr-only"> more tools</span>
                </span>
              )}
            </span>
          }
        >
          Tooling
        </DisclosurePanelTrigger>
        <DisclosurePanelContent>
          <div className="p-4">
            <ProjectFields section="tools" />
          </div>
        </DisclosurePanelContent>
      </DisclosurePanel>
      <CatalogSourcesPanel />
    </div>
  );
};

export const ProjectSetup = ({
  canContinue,
  headingRef,
  onContinue,
}: {
  readonly canContinue: boolean;
  readonly headingRef?: Ref<HTMLHeadingElement>;
  readonly onContinue: () => void;
}) => (
  <>
    <h2
      ref={headingRef}
      tabIndex={-1}
      className="mb-5 scroll-mt-20 font-heading text-xl font-semibold tracking-tight focus:outline-none"
    >
      Set up your project
    </h2>
    <div className="space-y-5">
      <ProjectFields section="project" />
      <ToolSettings />
      <Button
        size="xl"
        className="w-full justify-between"
        disabled={!canContinue}
        onClick={onContinue}
      >
        Next: Explore targets <ArrowRight />
      </Button>
    </div>
  </>
);

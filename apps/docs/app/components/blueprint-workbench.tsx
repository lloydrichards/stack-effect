"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clipboard,
  LayersArrowUp,
  RotateCcw,
} from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { AnsiTerminal } from "~/components/atoms/ansi-terminal";
import { Button } from "~/components/atoms/button";
import { ExampleLink } from "~/components/organisms/example-link";
import recipes from "~/content/reference/cli/examples.json";
import {
  type CopyStatus as CopyStatusValue,
  useCopyToClipboard,
} from "~/hooks/use-copy-to-clipboard";
import { cn } from "~/lib/utils";

const steps = ["Selection", "Blueprint", "Apply preview", "Finalize"] as const;

type Step = (typeof steps)[number];

type Recipe = (typeof recipes)[number];

const reset = "\u001b[0m";
const green = "\u001b[32m";

export const BlueprintWorkbench = () => {
  const [recipe, setRecipe] = useState(recipes[0]);
  const [stepIndex, setStepIndex] = useState(0);

  const {
    status: copyStatus,
    copy: copyCommand,
    reset: resetCopyStatus,
  } = useCopyToClipboard();

  const step = steps[stepIndex] ?? steps[0];

  const selectRecipe = useCallback(
    (candidate: Recipe) => {
      setRecipe(candidate);
      setStepIndex(0);
      resetCopyStatus();
    },
    [resetCopyStatus],
  );

  if (!recipe) return null;

  const command = recipe.createCommand + " --dry-run";

  return (
    <section
      className="my-10 w-full min-w-0 max-w-full overflow-hidden rounded-md border bg-card shadow-sm"
      aria-labelledby="workbench-title"
    >
      <div className="grid border-b xl:grid-cols-[minmax(22rem,1fr)_minmax(34rem,40rem)] xl:items-stretch">
        <div className="min-w-0 p-5 md:p-7">
          <p className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <LayersArrowUp aria-hidden="true" /> Interactive dry run
          </p>
          <h2
            id="workbench-title"
            className="mt-2 font-heading text-h4 font-semibold"
          >
            See a selection become a repository.
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Choose a recipe to see its dependencies, files, and setup commands.
            These previews use the catalog built with this site.
          </p>
        </div>
        <div className="grid min-w-0 gap-2 border-t p-4 md:grid-cols-3 xl:border-t-0 xl:border-l">
          {recipes.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === recipe.id}
              onClick={() => selectRecipe(candidate)}
              className={cn(
                "min-w-0 rounded-sm border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-w-32",
                candidate.id === recipe.id
                  ? "border-primary bg-accent text-accent-foreground"
                  : "bg-background hover:bg-muted",
              )}
            >
              <span className="block text-sm font-medium">
                {candidate.label}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {candidate.summary}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="border-b lg:border-r lg:border-b-0">
          <div
            className="grid grid-cols-4 lg:block"
            aria-label="Composition lifecycle"
          >
            {steps.map((candidate, index) => (
              <button
                key={candidate}
                type="button"
                onClick={() => setStepIndex(index)}
                aria-current={candidate === step ? "step" : undefined}
                className={cn(
                  "min-h-11 w-full border-r px-2 py-3 text-left font-mono text-xs transition-colors last:border-r-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-3 lg:min-h-0 lg:border-r-0 lg:border-b lg:px-5 lg:py-4",
                  candidate === step
                    ? "bg-accent font-semibold text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span className="mr-2 hidden text-primary sm:inline">
                  0{index + 1}
                </span>
                {candidate}
              </button>
            ))}
          </div>
          <div className="hidden p-5 lg:block">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {recipe.summary}
            </p>
          </div>
        </div>

        <div className="min-w-0 p-4 md:p-6">
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {recipe.label}: {step}
          </p>
          <AnimatedHeight>
            <StepContent
              recipe={recipe}
              step={step}
              command={command}
              copyStatus={copyStatus}
              onCopy={(value) => void copyCommand(value).catch(reportError)}
            />
          </AnimatedHeight>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
              disabled={stepIndex === 0}
            >
              <ArrowLeft data-icon="inline-start" aria-hidden="true" /> Previous
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStepIndex(0)}
              disabled={stepIndex === 0}
            >
              <RotateCcw data-icon="inline-start" aria-hidden="true" /> Restart
            </Button>
            {step === "Finalize" ? (
              <ExampleLink href={recipe.builderHref} destination="Builder" />
            ) : (
              <Button
                size="sm"
                onClick={() => setStepIndex((index) => index + 1)}
              >
                Next <ArrowRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

const AnimatedHeight = ({ children }: { children: React.ReactNode }) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useLayoutEffect(() => {
    const content = contentRef.current;

    if (!content || typeof ResizeObserver === "undefined") return;

    const measure = () => setHeight(content.getBoundingClientRect().height);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(content);

    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="h-(--panel-height) overflow-hidden transition-[height] duration-300 ease-out-expo motion-reduce:transition-none"
      style={{
        "--panel-height": height === undefined ? "auto" : `${height}px`,
      }}
    >
      <div ref={contentRef}>{children}</div>
    </div>
  );
};

const StepContent = ({
  recipe,
  step,
  command,
  copyStatus,
  onCopy,
}: {
  recipe: Recipe;
  step: Step;
  command: string;
  copyStatus: CopyStatusValue;
  onCopy: (value: string) => void;
}) => {
  switch (step) {
    case "Selection":
      return (
        <SelectionStep
          command={command}
          copyStatus={copyStatus}
          onCopy={onCopy}
        />
      );
    case "Blueprint":
      return (
        <TerminalStep
          eyebrow="Dependencies"
          title="Inspect the resolved Blueprint."
          detail="Follow the arrows to see which modules and targets each feature needs."
          terminalTitle="stack-effect · blueprint"
          output={recipe.blueprint}
        />
      );
    case "Apply preview":
      return (
        <TerminalStep
          eyebrow="File changes"
          title="Preview what Apply would change."
          detail={`In an empty directory, the CLI reports ${recipe.totals}. Builder also counts stack.effect.json, which the CLI writes after Apply. A dry run leaves the directory untouched.`}
          terminalTitle="stack-effect · apply preview"
          output={recipe.apply}
        />
      );
    case "Finalize":
      return (
        <TerminalStep
          eyebrow="Finalize report"
          title={`${recipe.label} is ready to create.`}
          detail="Review these setup commands before creating the project. Copy the create command to run the recipe without --dry-run."
          terminalTitle="stack-effect · finalize"
          output={
            recipe.createCommand + "\n\nSetup commands\n" + recipe.finalize
          }
          copy={{
            status: copyStatus,
            value: recipe.createCommand,
            onCopy,
          }}
        />
      );
  }
};

const SelectionStep = ({
  command,
  copyStatus,
  onCopy,
}: {
  command: string;
  copyStatus: CopyStatusValue;
  onCopy: (value: string) => void;
}) => {
  return (
    <div>
      <StepHeading
        eyebrow="Selection"
        title="Preview this recipe."
        detail="Each --target selects a project component and its features. Run the command to see what the CLI would create without writing any files."
      />
      <div className="relative">
        <AnsiTerminal
          title="stack-effect · dry run"
          className="mt-5 mb-0"
          input={green + "$" + reset + " " + command}
        />
        <CopyCommandButton
          copiedLabel="Command copied"
          idleLabel="Copy command"
          status={copyStatus}
          onClick={() => onCopy(command)}
        />
        <span className="sr-only">{command}</span>
      </div>
      <CopyStatus status={copyStatus} />
    </div>
  );
};

const TerminalStep = ({
  eyebrow,
  title,
  detail,
  terminalTitle,
  output,
  copy,
}: {
  eyebrow: string;
  title: string;
  detail: string;
  terminalTitle: string;
  output: string;
  copy?: {
    status: CopyStatusValue;
    value: string;
    onCopy: (value: string) => void;
  };
}) => {
  return (
    <div>
      <StepHeading eyebrow={eyebrow} title={title} detail={detail} />
      <div className="relative">
        <AnsiTerminal
          title={terminalTitle}
          className="mt-5 mb-0 [&_pre]:max-h-96"
          input={output}
        />
        {copy ? (
          <CopyCommandButton
            copiedLabel="Create command copied"
            idleLabel="Copy create command"
            status={copy.status}
            onClick={() => copy.onCopy(copy.value)}
          />
        ) : null}
      </div>
      {copy ? <CopyStatus status={copy.status} /> : null}
    </div>
  );
};

const CopyCommandButton = ({
  copiedLabel,
  idleLabel,
  status,
  onClick,
}: {
  copiedLabel: string;
  idleLabel: string;
  status: CopyStatusValue;
  onClick: () => void;
}) => {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      onClick={onClick}
      className="absolute top-0 right-0 sm:top-0.5 sm:right-2"
      aria-label={status === "copied" ? copiedLabel : idleLabel}
    >
      {status === "copied" ? (
        <Check aria-hidden="true" />
      ) : (
        <Clipboard aria-hidden="true" />
      )}
    </Button>
  );
};

const CopyStatus = ({ status }: { status: CopyStatusValue }) => {
  return (
    <p
      role="status"
      className={cn(
        "mt-2 min-h-5 text-xs",
        status === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {status === "copied"
        ? "Command copied."
        : status === "error"
          ? "Couldn’t copy. Select the command manually."
          : null}
    </p>
  );
};

const StepHeading = ({
  eyebrow,
  title,
  detail,
}: {
  eyebrow: string;
  title: string;
  detail: string;
}) => {
  return (
    <div>
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
        {eyebrow}
      </p>
      <h3 className="mt-1 font-heading text-h4 font-semibold">{title}</h3>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        {detail}
      </p>
    </div>
  );
};

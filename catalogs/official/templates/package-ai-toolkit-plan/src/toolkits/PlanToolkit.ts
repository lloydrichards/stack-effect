import { Array as Arr, Effect, {{stack:#if telemetryMetrics}}Metric, {{stack:/if}}SynchronizedRef, Schema, String } from "effect";
import { Tool, Toolkit } from "effect/ai";

{{stack:#if telemetryMetrics}}const planUnavailable = Metric.counter("ai.chat.plan.unavailable", {
  incremental: true,
});

{{stack:/if}}
const PlanStatus = Schema.Literals([
  "pending",
  "in_progress",
  "completed",
  "skipped",
] as const);

const PlanStep = Schema.Struct({
  content: Schema.String,
  status: PlanStatus,
});

type PlanStep = typeof PlanStep.Type;

const StepIndex = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const PlanResponse = Schema.Struct({
  steps: Schema.Array(
    Schema.Struct({
      index: StepIndex,
      content: Schema.String,
      status: PlanStatus,
    }),
  ),
});

type PlanResponse = typeof PlanResponse.Type;

const planCreateTool = Tool.make("plan_create", {
  description: String.stripMargin(`
    |Create an ordered plan for multi-step work. Replaces any existing plan.
    |All steps start as 'pending'.
    `),
  parameters: Schema.Struct({
    steps: Schema.NonEmptyArray(Schema.String),
  }),
  success: PlanResponse,
  failure: Schema.String,
  failureMode: "return",
});

const planUpdateTool = Tool.make("plan_update", {
  description: String.stripMargin(`
    |Update a step's status by 0-based index.
    |Statuses: pending, in_progress, completed, skipped.
    |Only one step may be in_progress; setting a new one auto-completes the prior.
    `),
  parameters: Schema.Struct({
    stepIndex: StepIndex,
    status: PlanStatus,
  }),
  success: PlanResponse,
  failure: Schema.String,
  failureMode: "return",
});

const planGetTool = Tool.make("plan_get", {
  description: String.stripMargin(`
    |Retrieve the current plan and step statuses.
    `),
  parameters: Tool.EmptyParams,
  success: Schema.Union([
    PlanResponse,
    Schema.Struct({ message: Schema.String }),
  ]),
  failure: Schema.String,
  failureMode: "return",
});

/** Tracks an ordered plan with at most one step in progress. */
export const PlanToolkit = Toolkit.make(
  planCreateTool,
  planUpdateTool,
  planGetTool,
);

const formatPlan = (steps: Array<PlanStep>): PlanResponse => ({
  steps: Arr.map(steps, (step, index) => ({ index, ...step })),
});

export const PlanToolkitHandlers = PlanToolkit.toLayer(
  Effect.gen(function* () {
    const planRef = yield* SynchronizedRef.make<Array<PlanStep>>([]);

    return {
      plan_create: Effect.fnUntraced(function* (params) {
        const steps = Arr.map(params.steps, (content) =>
          PlanStep.make({ content, status: "pending" }),
        );

        yield* SynchronizedRef.set(planRef, steps);

        return formatPlan(steps);
      }),

      plan_update: ({ stepIndex, status }) =>
        SynchronizedRef.modifyEffect(planRef, (steps) => {
          if (Arr.isArrayEmpty(steps)) {
            return Effect.fail("No plan exists. Use plan_create first."){{stack:#if telemetryMetrics}}.pipe(
              Effect.tapError(() =>
                Metric.update(
                  Metric.withAttributes(planUnavailable, {
                    operation: "update",
                    reason: "no_plan",
                  }),
                  1,
                ),
              ),
            ){{stack:/if}};
          }

          if (stepIndex >= steps.length) {
            return Effect.fail(
              `Invalid step index ${stepIndex}. Plan has ${steps.length} steps (0-${steps.length - 1}).`,
            ){{stack:#if telemetryMetrics}}.pipe(
              Effect.tapError(() =>
                Metric.update(
                  Metric.withAttributes(planUnavailable, {
                    operation: "update",
                    reason: "invalid_step",
                  }),
                  1,
                ),
              ),
            ){{stack:/if}};
          }

          const updated = Arr.map(steps, (step, index): PlanStep => {
            if (index === stepIndex) return { ...step, status };

            if (status === "in_progress" && step.status === "in_progress")
              return { ...step, status: "completed" };

            return step;
          });

          return Effect.succeed([formatPlan(updated), updated] as const);
        }),

      plan_get: () =>
        SynchronizedRef.get(planRef).pipe(
{{stack:#if telemetryMetrics}}          Effect.tap((steps) =>
            Arr.isArrayEmpty(steps)
              ? Metric.update(
                  Metric.withAttributes(planUnavailable, {
                    operation: "get",
                    reason: "no_plan",
                  }),
                  1,
                )
              : Effect.void,
          ),
{{stack:/if}}
          Effect.map((steps) =>
            Arr.isArrayEmpty(steps)
              ? { message: "No plan exists. Use plan_create to create one." }
              : formatPlan(steps),
          ),
        ),
    };
  }),
);

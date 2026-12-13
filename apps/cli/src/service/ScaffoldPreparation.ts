import type { Blueprint } from "@repo/domain/Blueprint";
import { type Plan, PlanError } from "@repo/domain/Plan";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import { Effect } from "effect";

type ScaffoldInput = {
  readonly blueprint: Blueprint;
  readonly config: StackConfig;
  readonly repositoryRoot: string;
};

export const prepareFinalize = Effect.fn("prepareFinalize")(function* (
  request: ScaffoldInput,
  plan: Plan,
) {
  const finalizer = yield* Finalizer;

  return yield* finalizer.scripts(request.blueprint, {
    config: request.config,
    repositoryRoot: request.repositoryRoot,
    baseline: plan.baseline,
  });
});

export const prepareScaffold = Effect.fn("prepareScaffold")(function* (
  request: ScaffoldInput,
) {
  const planner = yield* Planner;
  const plan = yield* planner.build(request);
  const scripts = yield* prepareFinalize(request, plan);

  return { plan, scripts };
});

/** Plans like `prepareScaffold` and keeps the captured state, so a conflict can be previewed in memory before it is decided. */
export const prepareCapturedScaffold = Effect.fn("prepareCapturedScaffold")(
  function* (request: ScaffoldInput) {
    const planner = yield* Planner;

    const { plan, originalContents, resolve } = yield* planner
      .capture(request)
      .pipe(
        Effect.catchTag(
          "CaptureDrift",
          ({ message }) => new PlanError({ message }),
        ),
      );

    const scripts = yield* prepareFinalize(request, plan);

    return { plan, scripts, originalContents, preview: resolve };
  },
);

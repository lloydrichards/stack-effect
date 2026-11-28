import type { Blueprint } from "@repo/domain/Blueprint";
import type { StackConfig } from "@repo/domain/StackConfig";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import { Effect } from "effect";

export const prepareScaffold = Effect.fn("prepareScaffold")(
  function* (request: {
    readonly blueprint: Blueprint;
    readonly config: StackConfig;
    readonly repositoryRoot: string;
  }) {
    const planner = yield* Planner;
    const finalizer = yield* Finalizer;
    const plan = yield* planner.build(request);
    const scripts = yield* finalizer.scripts(request.blueprint, {
      config: request.config,
      repositoryRoot: request.repositoryRoot,
      baseline: plan.baseline,
    });

    return { plan, scripts };
  },
);

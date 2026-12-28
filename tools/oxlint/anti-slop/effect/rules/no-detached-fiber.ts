import { defineRule, type ESTree } from "@oxlint/plugins";

import { effectMethod } from "../shared/effect-method.ts";
import { resolveConst } from "../shared/static-values.ts";

export const noDetachedFiber = defineRule({
  meta: {
    type: "problem",
    messages: {
      detached:
        "Give this worker an owner. Use Effect.forkScoped, forkIn or forkChild so shutdown interrupts it.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(call) {
        const source = context.sourceCode;
        // A bare forkDetach can also be a pipe step or a higher-order callback.
        const detached = (value: ESTree.Expression) =>
          effectMethod(source, resolveConst(source, value)) === "forkDetach";

        if (detached(call.callee))
          context.report({ node: call, messageId: "detached" });
        for (const step of call.arguments) {
          if (step.type !== "SpreadElement" && detached(step))
            context.report({ node: step, messageId: "detached" });
        }
      },
    };
  },
});

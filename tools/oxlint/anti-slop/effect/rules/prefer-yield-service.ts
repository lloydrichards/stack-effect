import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";
import { effectMethod } from "../shared/effect-method.ts";
import { resolveConst } from "../shared/static-values.ts";

// Effect.setContext replaces the execution context, which can be intentional
// when the lifetime of a resource belongs to a different scope.
function providesContext(source: SourceCode, callee: ESTree.Expression): boolean {
  const fn = resolveConst(source, callee);
  for (const module of ["Effect", "Stream"]) {
    const name = effectMethod(source, fn, module);
    if (name === "provide" || name === "provideContext") return true;
  }
  return effectMethod(source, fn, "Layer") === "succeedContext";
}

export const preferYieldServiceRule = defineRule({
  meta: {
    type: "problem",
    messages: {
      reprovidedContext:
        "Yield the services you need instead of passing a captured Effect.context() into a nested operation.",
    },
  },
  create(context) {
    const source = context.sourceCode;
    return {
      CallExpression(node) {
        const argument = node.arguments.at(-1);
        if (!argument || argument.type === "SpreadElement") return;
        const value = resolveConst(source, argument);
        if (value.type !== "YieldExpression" || !value.delegate || !value.argument) return;
        const capture = resolveConst(source, value.argument);
        if (
          capture.type !== "CallExpression" ||
          effectMethod(source, resolveConst(source, capture.callee)) !== "context"
        )
          return;
        if (providesContext(source, node.callee)) {
          context.report({ node: argument, messageId: "reprovidedContext" });
        }
      },
    };
  },
});

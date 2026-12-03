import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";

import { effectMethod } from "../shared/effect-method.ts";
import { isStringLiteral } from "../shared/tagged-values.ts";

const effectFunctions = new Set(["fn", "fnUntraced", "fnUntracedEager"]);

const isEffectBody = (
  sourceCode: SourceCode,
  fn: ESTree.Function | ESTree.ArrowFunctionExpression,
) => {
  const call = fn.parent;

  if (call?.type !== "CallExpression") return false;
  const { callee } = call;

  if (callee.type === "CallExpression") {
    const name = callee.arguments[0];

    return (
      call.arguments[0] === fn &&
      (isStringLiteral(name) || name?.type === "TemplateLiteral") &&
      effectMethod(sourceCode, callee.callee) === "fn"
    );
  }

  const method = effectMethod(sourceCode, callee);

  if (method === "gen") return call.arguments[0] === fn || call.arguments[1] === fn;

  return call.arguments[0] === fn && method !== undefined && effectFunctions.has(method);
};

export const throwInEffectGenRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep failures in the typed error channel inside Effect generators and functions.",
    },
    messages: {
      throw:
        "Keep this failure in the typed error channel. Use return yield* with a tagged error or Effect.fail in a generator, or return Effect.fail from a plain function.",
    },
  },
  createOnce(context) {
    return {
      ThrowStatement(node) {
        for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
          if (parent.type === "FunctionDeclaration" || parent.type === "StaticBlock") return;
          if (parent.type !== "FunctionExpression" && parent.type !== "ArrowFunctionExpression")
            continue;

          if (isEffectBody(context.sourceCode, parent)) {
            context.report({ node, messageId: "throw" });
          }
          return;
        }
      },
    };
  },
});

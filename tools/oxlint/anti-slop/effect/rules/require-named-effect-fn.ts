import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";

import { resolveVariable } from "../../shared/scope.ts";
import { effectMethod } from "../shared/effect-method.ts";
import { isStringLiteral, propertyName } from "../shared/tagged-values.ts";

const isFunction = (node: ESTree.Node | null | undefined) =>
  node?.type === "FunctionExpression" || node?.type === "ArrowFunctionExpression";

const isBodyArgument = (sourceCode: SourceCode, node: ESTree.Argument) => {
  if (isFunction(node)) return true;

  if (node.type === "ObjectExpression") {
    return node.properties.some(
      (property) => property.type === "Property" && propertyName(property) === "self",
    );
  }

  if (node.type !== "Identifier") return false;
  const binding = resolveVariable(sourceCode, node)?.defs[0];
  if (binding?.node.type === "FunctionDeclaration") return true;

  return (
    binding?.node.type === "VariableDeclarator" &&
    binding.parent?.type === "VariableDeclaration" &&
    binding.parent.kind === "const" &&
    isFunction(binding.node.init)
  );
};

const isBlankName = (node: ESTree.Argument) => {
  if (isStringLiteral(node)) return node.value.trim() === "";

  return (
    node.type === "TemplateLiteral" &&
    node.expressions.length === 0 &&
    node.quasis[0]?.value.cooked?.trim() === ""
  );
};

export const requireNamedEffectFnRule = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require a name when using the traced Effect.fn constructor." },
    messages: {
      unnamed:
        'Give Effect.fn a span name such as Effect.fn("Owner.operation")(body), or use Effect.fnUntraced for a step that needs no span.',
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const first = node.arguments[0];
        if (first === undefined || effectMethod(context.sourceCode, node.callee) !== "fn") return;

        if (isBodyArgument(context.sourceCode, first) || isBlankName(first)) {
          context.report({ node: first, messageId: "unnamed" });
        }
      },
    };
  },
});

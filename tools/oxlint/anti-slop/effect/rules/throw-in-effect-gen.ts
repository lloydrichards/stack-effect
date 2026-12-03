import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";

import { resolveVariable } from "../../shared/scope.ts";
import { isStringLiteral } from "../shared/tagged-values.ts";

const effectFunctions = new Set(["fn", "fnUntraced", "fnUntracedEager"]);

const importBinding = (sourceCode: SourceCode, node: ESTree.Expression) => {
  if (node.type !== "Identifier") return undefined;
  const binding = resolveVariable(sourceCode, node)?.defs[0];

  if (binding?.type !== "ImportBinding" || binding.parent?.type !== "ImportDeclaration") {
    return undefined;
  }

  return { source: binding.parent.source.value, specifier: binding.node };
};

const importedName = (specifier: ESTree.Node) => {
  if (specifier.type !== "ImportSpecifier") return undefined;
  const { imported } = specifier;

  return imported.type === "Literal" ? imported.value : imported.name;
};

const memberName = (member: ESTree.MemberExpression) => {
  if (member.computed) {
    return isStringLiteral(member.property) ? member.property.value : undefined;
  }

  return member.property.type === "Identifier" ? member.property.name : undefined;
};

const isEffectModule = (sourceCode: SourceCode, expression: ESTree.Expression) => {
  if (expression.type === "MemberExpression" && memberName(expression) === "Effect") {
    const binding = importBinding(sourceCode, expression.object);

    return binding?.source === "effect" && binding.specifier.type === "ImportNamespaceSpecifier";
  }

  const binding = importBinding(sourceCode, expression);

  return (
    (binding?.source === "effect" && importedName(binding.specifier) === "Effect") ||
    (binding?.source === "effect/Effect" && binding.specifier.type === "ImportNamespaceSpecifier")
  );
};

const effectMethod = (sourceCode: SourceCode, callee: ESTree.Expression) => {
  if (callee.type === "MemberExpression" && isEffectModule(sourceCode, callee.object)) {
    return memberName(callee);
  }

  const binding = importBinding(sourceCode, callee);

  return binding?.source === "effect/Effect" ? importedName(binding.specifier) : undefined;
};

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

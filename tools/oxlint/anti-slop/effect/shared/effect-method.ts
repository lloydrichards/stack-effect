import type { ESTree, SourceCode } from "@oxlint/plugins";

import { resolveVariable } from "../../shared/scope.ts";
import { isStringLiteral } from "./tagged-values.ts";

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

const isEffectModule = (
  sourceCode: SourceCode,
  expression: ESTree.Expression,
  moduleName: string,
) => {
  if (expression.type === "MemberExpression" && memberName(expression) === moduleName) {
    const binding = importBinding(sourceCode, expression.object);

    return binding?.source === "effect" && binding.specifier.type === "ImportNamespaceSpecifier";
  }

  const binding = importBinding(sourceCode, expression);

  return (
    (binding?.source === "effect" && importedName(binding.specifier) === moduleName) ||
    (binding?.source === `effect/${moduleName}` &&
      binding.specifier.type === "ImportNamespaceSpecifier")
  );
};

export const effectMethod = (
  sourceCode: SourceCode,
  callee: ESTree.Expression,
  moduleName = "Effect",
) => {
  if (callee.type === "MemberExpression" && isEffectModule(sourceCode, callee.object, moduleName)) {
    return memberName(callee);
  }

  const binding = importBinding(sourceCode, callee);

  return binding?.source === `effect/${moduleName}` ? importedName(binding.specifier) : undefined;
};

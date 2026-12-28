import type { ESTree, SourceCode } from "@oxlint/plugins";
import { keyName, resolveIdentifier } from "./effect-modules.ts";

/** Resolve a field selection or a simple const destructuring, respecting shadowing. */
export function selection(source: SourceCode, node: ESTree.Expression) {
  if (node.type === "MemberExpression") {
    if (node.computed && node.property.type !== "Literal") return;
    return { object: node.object, key: keyName(node.property) };
  }
  if (node.type !== "Identifier") return;
  const def = resolveIdentifier(source, node)?.defs[0];
  if (def?.parent?.type !== "VariableDeclaration" || def.parent.kind !== "const" ||
    def.node.type !== "VariableDeclarator" || def.node.id.type !== "ObjectPattern" || !def.node.init) return;
  for (const p of def.node.id.properties) {
    if (p.type === "Property" && (!p.computed || p.key.type === "Literal") &&
      p.value.type === "Identifier" && p.value.name === node.name) {
      return { object: def.node.init, key: keyName(p.key) };
    }
  }
}

import type { ESTree, SourceCode } from "@oxlint/plugins";
import { keyName } from "./effect-modules.ts";
import { selection } from "./static-fields.ts";
import { memberWritten, resolveConst, wrapped } from "./static-values.ts";

/** Last write wins. Null means absent, undefined means an unknown write might supply this field. */
export function staticField(
  source: SourceCode,
  object: ESTree.Expression,
  key: string,
  before: number,
  visited = new Map<ESTree.Node, null | undefined>(),
): ESTree.Expression | null | undefined {
  const value = resolveConst(source, object);
  if (value.type !== "ObjectExpression") return;
  // Each spread takes its own snapshot. Check writes before reusing a sibling's result.
  const owner = wrapped(value).parent;
  if (
    owner?.type === "VariableDeclarator" &&
    owner.id.type === "Identifier" &&
    memberWritten(source, owner.id, before)
  )
    return;
  // An active cycle is unknown. A completed sibling without the key is absent.
  if (visited.has(value)) return visited.get(value);
  visited.set(value, undefined);
  for (let i = value.properties.length - 1; i >= 0; i--) {
    const p = value.properties[i];
    if (p.type === "SpreadElement") {
      const field = staticField(source, p.argument, key, p.range[0], visited);
      if (field !== null) return field;
      continue;
    }
    if (p.computed && p.key.type === "TemplateLiteral" && !p.key.expressions.length) {
      if (p.key.quasis[0].value.cooked === key) return p.value;
      continue;
    }
    if (p.computed && p.key.type !== "Literal") return;
    if (keyName(p.key) === key) return p.value;
  }
  visited.set(value, null);
  return null;
}

export function resolveValue(source: SourceCode, expression: ESTree.Expression): ESTree.Expression {
  let value = resolveConst(source, expression);
  const seen = new Set<ESTree.Node>();
  while (!seen.has(value)) {
    seen.add(value);
    const field = selection(source, value);
    if (!field?.key) break;
    const next = staticField(source, field.object, field.key, value.range[0]);
    if (!next) break;
    value = resolveConst(source, next);
  }
  return value;
}

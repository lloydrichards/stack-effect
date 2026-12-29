import type { ESTree, SourceCode } from "@oxlint/plugins";
import { keyName } from "./effect-modules.ts";
import { selection } from "./static-fields.ts";
import { memberWritten, resolveConst, wrapped } from "./static-values.ts";

type Write = { key: string; value: ESTree.Expression; end: number };
type Writes = Map<ESTree.ObjectExpression, Write[]>;

// Only simple writes in enclosing blocks are guaranteed to precede this read.
// Track the receiving object, not the spelling of a local alias.
export function objectWrites(source: SourceCode, read: ESTree.Node): Writes {
  const blocks: Array<ESTree.BlockStatement | ESTree.Program> = [];
  for (let node = read.parent; node; node = node.parent) {
    if (node.type === "Program" || node.type === "BlockStatement") blocks.push(node);
  }
  const writes: Writes = new Map();
  for (const block of blocks.toReversed()) {
    for (const statement of block.body) {
      if (statement.range[1] > read.range[0]) break;
      if (statement.type !== "ExpressionStatement") continue;
      const assignment = statement.expression;
      if (assignment.type !== "AssignmentExpression" || assignment.operator !== "=" ||
          assignment.left.type !== "MemberExpression") continue;
      const field = selection(source, assignment.left);
      if (!field?.key) continue;
      const target = resolveValue(source, field.object, writes);
      if (target.type !== "ObjectExpression") continue;
      const history = writes.get(target) ?? [];
      history.push({ key: field.key, value: assignment.right, end: assignment.range[1] });
      writes.set(target, history);
    }
  }
  return writes;
}

/** Last write wins. Null means absent, undefined means an unknown write might supply this field. */
export function staticField(
  source: SourceCode,
  object: ESTree.Expression,
  key: string,
  before: number,
  visited = new Map<ESTree.Node, null | undefined>(),
  writes?: Writes,
): ESTree.Expression | null | undefined {
  const value = resolveConst(source, object);
  if (value.type !== "ObjectExpression") return;
  const latest = writes?.get(value)?.findLast((w) => w.key === key && w.end <= before);
  if (latest) return latest.value;
  // Each spread takes its own snapshot. Check writes before reusing a sibling's result.
  const owner = wrapped(value).parent;
  if (
    !writes && owner?.type === "VariableDeclarator" &&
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
      const field = staticField(source, p.argument, key, p.range[0], visited, writes);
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

export function resolveValue(
  source: SourceCode,
  expression: ESTree.Expression,
  writes?: Writes,
  seen = new Set<ESTree.Node>(),
): ESTree.Expression {
  let value = resolveConst(source, expression);
  while (!seen.has(value)) {
    seen.add(value);
    const field = selection(source, value);
    if (!field?.key) break;
    // Destructuring captures the value at the initializer, before later edits.
    const receiver = writes ? resolveValue(source, field.object, writes, seen) : field.object;
    const before = writes ? field.object.range[0] : value.range[0];
    const next = staticField(source, receiver, field.key, before, undefined, writes);
    if (!next) break;
    value = resolveConst(source, next);
  }
  return value;
}

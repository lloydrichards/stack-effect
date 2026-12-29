import type { ESTree, SourceCode } from "@oxlint/plugins";
import { effectMethod, isEffectPipe } from "./effect-method.ts";
import { isFunction, keyName, pipeReceiver, resolveIdentifier, type FunctionNode } from "./effect-modules.ts";
import { selection } from "./static-fields.ts";
import { objectWrites, resolveValue } from "./static-options.ts";
import { resolveConst } from "./static-values.ts";

export function localCallback(source: SourceCode, arg: ESTree.Argument | undefined): FunctionNode | undefined {
  if (!arg || arg.type === "SpreadElement") return;
  const value = resolveValue(source, arg);
  if (isFunction(value)) return value;
  if (value.type !== "Identifier") return;
  const binding = resolveIdentifier(source, value);
  const fn = binding?.defs[0]?.node;
  if (fn?.type === "FunctionDeclaration" && !binding?.references.some((ref) => ref.isWrite()))
    return fn;
}

const causes = new Set([
  "fail",
  "die",
  "combine",
  "fromReasons",
  "makeFailReason",
  "makeDieReason",
]);

function copies(source: SourceCode, fn: ESTree.Expression) {
  if (fn.type === "Identifier" && !resolveIdentifier(source, fn)?.defs.length)
    return fn.name === "String" || fn.name === "Error";
  return causes.has(effectMethod(source, fn, "Cause") ?? "");
}

// A function or allowlist can mask fields. A null or undefined replacer preserves the values.
function serializes(source: SourceCode, fn: ESTree.Expression, args: ESTree.Argument[]) {
  const field = selection(source, fn);
  if (field?.key !== "stringify") return false;
  if (args[0]?.type === "SpreadElement") return false;
  const replacer = args[1];
  if (replacer) {
    if (replacer.type === "SpreadElement") return false;
    const value = resolveConst(source, replacer);
    const absent = (value.type === "Literal" && value.value === null) ||
      (value.type === "Identifier" && value.name === "undefined" &&
        !resolveIdentifier(source, value)?.defs.length) ||
      (value.type === "UnaryExpression" && value.operator === "void");
    if (!absent) return false;
  }
  const object = resolveConst(source, field.object);
  return object.type === "Identifier" && object.name === "JSON" &&
    !resolveIdentifier(source, object)?.defs.length;
}

function reveals(source: SourceCode, fn: ESTree.Expression) {
  return effectMethod(source, resolveConst(source, fn), "Redacted") === "value";
}

// Trace values copied to an output. A boolean check, a length and an adapter
// consuming the secret don't expose the underlying value by themselves.
export function exposed(source: SourceCode, argument: ESTree.Argument) {
  const writes = objectWrites(source, argument);
  const seen = new Set<ESTree.Node>();
  const inspect = (item: ESTree.Argument | null): boolean => {
    if (!item) return false;
    const node = resolveValue(source, item.type === "SpreadElement" ? item.argument : item, writes);
    if (seen.has(node)) return false;
    seen.add(node);
    switch (node.type) {
      case "CallExpression": {
        const fn = resolveConst(source, node.callee);
        if (reveals(source, fn)) return true;
        if (copies(source, fn) || serializes(source, fn, node.arguments))
          return node.arguments.some(inspect);
        const last = node.arguments.at(-1);
        return (
          !!last &&
          last.type !== "SpreadElement" &&
          (!!pipeReceiver(node) || isEffectPipe(source, fn)) &&
          reveals(source, last)
        );
      }
      case "NewExpression":
        return copies(source, node.callee) && node.arguments.some(inspect);
      case "ArrayExpression":
        return node.elements.some(inspect);
      case "ObjectExpression":
        return fields(node, new Set());
      case "TemplateLiteral":
        return node.expressions.some(inspect);
      case "ConditionalExpression":
        return inspect(node.consequent) || inspect(node.alternate);
      case "LogicalExpression":
        return (node.operator !== "&&" && inspect(node.left)) || inspect(node.right);
      case "BinaryExpression":
        return node.operator === "+" && (inspect(node.left) || inspect(node.right));
      case "SequenceExpression":
        return inspect(node.expressions.at(-1) ?? null);
      default:
        return false;
    }
  };
  // Fields assigned later hide earlier ones, including values from a spread.
  // Sibling objects can spread the same source with different overrides.
  const fields = (
    object: ESTree.ObjectExpression,
    written: Set<string>,
    spreads = new Set<ESTree.ObjectExpression>(),
    before = argument.range[0],
  ): boolean => {
    for (const write of writes.get(object)?.toReversed() ?? []) {
      if (write.end > before || written.has(write.key)) continue;
      written.add(write.key);
      if (inspect(write.value)) return true;
    }
    for (let index = object.properties.length - 1; index >= 0; index--) {
      const field = object.properties[index];
      if (field.type === "SpreadElement") {
        const value = resolveValue(source, field.argument, writes);
        if (value.type === "ObjectExpression") {
          if (spreads.has(value)) continue;
          spreads.add(value);
          if (fields(value, written, spreads, field.range[0])) return true;
        } else if (inspect(value)) return true;
        continue;
      }
      if (field.computed && field.key.type !== "PrivateIdentifier" && inspect(field.key))
        return true;
      const key = field.computed && field.key.type !== "PrivateIdentifier"
        ? resolveConst(source, field.key) : field.key;
      const name = key.type === "TemplateLiteral" && !key.expressions.length
        ? key.quasis[0].value.cooked
        : !field.computed || key.type === "Literal" ? keyName(key) : null;
      // An uncomputed __proto__ setter changes the prototype, never an own field.
      if (name === "__proto__" && !field.computed && !field.shorthand &&
          !field.method && field.kind === "init") continue;
      if (name !== null) {
        if (written.has(name)) continue;
        written.add(name);
      }
      if (inspect(field.value)) return true;
    }
    return false;
  };
  return inspect(argument);
}

// Only an adjacent pipeline step is known to receive the unwrapped value.
// A sanitizer or another transform changes what the next step sees.
export function exposedStep(
  source: SourceCode,
  call: ESTree.CallExpression,
  sink: (fn: ESTree.Expression) => boolean,
) {
  const receiver = pipeReceiver(call);
  if (!receiver && !isEffectPipe(source, resolveConst(source, call.callee))) return;
  const [input, ...steps] = receiver ? [receiver, ...call.arguments] : call.arguments;
  if (!input || input.type === "SpreadElement") return;
  let raw = false;
  for (const [index, step] of steps.entries()) {
    if (step.type === "SpreadElement") return;
    const fn = resolveConst(source, step);
    if (sink(fn) && (raw || (index === 0 && exposed(source, input)))) return step;
    raw = reveals(source, fn);
  }
}

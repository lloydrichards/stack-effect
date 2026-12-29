import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";
import { effectMethod } from "../shared/effect-method.ts";
import { resolveValue } from "../shared/static-options.ts";
import { selection } from "../shared/static-fields.ts";
import { resolveIdentifier, isFunction, returnedExpressions, type FunctionNode } from "../shared/effect-modules.ts";
import { exposed, exposedStep, localCallback } from "../shared/redacted.ts";
import { resolveConst } from "../shared/static-values.ts";

const telemetry = new Set([
  "log",
  "logInfo",
  "logDebug",
  "logTrace",
  "logError",
  "logFatal",
  "logWarning",
  "annotateLogs",
  "annotateLogsScoped",
  "withLogSpan",
  "annotateCurrentSpan",
  "annotateSpans",
  "linkSpans",
  "useSpan",
  "makeSpan",
  "makeSpanScoped",
  "withSpan",
  "withSpanScoped",
  "fn",
]);

function spanCallback(source: SourceCode, arg: ESTree.Argument | undefined) {
  if (!arg || arg.type === "SpreadElement") return;
  const value = resolveValue(source, arg);
  if (value.type !== "CallExpression") return localCallback(source, value);
  const fn = resolveConst(source, value.callee);
  const method = effectMethod(source, fn.type === "CallExpression" ? resolveConst(source, fn.callee) : fn);
  if (method === "fn" || method === "fnUntraced" || method === "fnUntracedEager")
    return localCallback(source, value.arguments[0]);
}

function spanWrite(source: SourceCode, fn: ESTree.Expression) {
  const field = selection(source, fn);
  if (!field || (field.key !== "attribute" && field.key !== "event" && field.key !== "addLinks"))
    return false;
  const span = resolveConst(source, field.object);
  if (span.type === "YieldExpression" && span.delegate && span.argument) {
    const effect = resolveConst(source, span.argument);
    if (effect.type !== "CallExpression") return effectMethod(source, effect) === "currentSpan";
    const factory = effectMethod(source, resolveConst(source, effect.callee));
    return factory === "makeSpan" || factory === "makeSpanScoped";
  }
  if (span.type !== "Identifier") return false;
  const def = resolveIdentifier(source, span)?.defs[0];
  if (def?.type !== "Parameter" || !isFunction(def.node) || def.node.params[0] !== def.name)
    return false;
  return def.node;
}

function telemetryTarget(source: SourceCode, expression: ESTree.Expression) {
  const fn = resolveConst(source, expression);
  if (fn.type === "CallExpression") {
    return effectMethod(source, resolveConst(source, fn.callee)) === "logWithLevel";
  }
  return telemetry.has(effectMethod(source, fn) ?? "") || spanWrite(source, fn);
}

export const noRedactedTelemetry = defineRule({
  meta: {
    type: "problem",
    messages: {
      leak: "Redacted.value exposes a secret in telemetry. Omit the value or log a non-sensitive status.",
    },
  },
  create(context) {
    const source = context.sourceCode;
    const callbacks = new WeakSet<FunctionNode>();
    const pending: Array<[FunctionNode, ESTree.Node]> = [];
    const report = (node: ESTree.Node) => context.report({ node, messageId: "leak" });
    const check = (node: ESTree.Node, target: boolean | FunctionNode) => {
      if (target === true) report(node);
      else if (target) pending.push([target, node]);
    };
    return {
      CallExpression(call) {
        const step = exposedStep(source, call, (fn) => Boolean(telemetryTarget(source, fn)));
        if (step) return check(step, telemetryTarget(source, step));
        const target = telemetryTarget(source, call.callee);
        if (!target) return;
        const method = effectMethod(source, resolveConst(source, call.callee));
        if (method === "useSpan") {
          const callback = spanCallback(source, call.arguments.at(-1));
          if (callback) callbacks.add(callback);
        }
        // withSpan(name, options) can compute its attributes when the effect runs.
        if (method === "withSpan") {
          const options = call.arguments[1];
          const callback = localCallback(source, options);
          if (options && callback && returnedExpressions(callback).some((value) => exposed(source, value)))
            report(options);
        }
        for (const arg of call.arguments) {
          if (exposed(source, arg)) check(arg, target);
        }
      },
      // The useSpan call can follow the function declaration. Only delay
      // potential leaks on a callback parameter, matched by binding.
      "Program:exit"() {
        for (const [callback, node] of pending) {
          if (callbacks.has(callback)) report(node);
        }
      },
    };
  },
});

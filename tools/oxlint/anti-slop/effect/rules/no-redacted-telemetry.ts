import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";
import { effectMethod } from "../shared/effect-method.ts";
import { selection } from "../shared/static-fields.ts";
import { resolveIdentifier, isFunction, returnedExpressions } from "../shared/effect-modules.ts";
import { exposed, exposedStep } from "../shared/redacted.ts";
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

function spanWrite(source: SourceCode, fn: ESTree.Expression) {
  const field = selection(source, fn);
  if (!field || (field.key !== "attribute" && field.key !== "event")) return false;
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
  const parent = def.node.parent;
  return (
    parent?.type === "CallExpression" &&
    effectMethod(source, resolveConst(source, parent.callee)) === "useSpan"
  );
}

function isTelemetry(source: SourceCode, expression: ESTree.Expression) {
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
  createOnce(context) {
    return {
      CallExpression(call) {
        const source = context.sourceCode;
        const step = exposedStep(source, call, (fn) => isTelemetry(source, fn));
        if (step) {
          context.report({ node: step, messageId: "leak" });
          return;
        }
        if (!isTelemetry(source, call.callee)) return;
        // withSpan(name, options) can compute its attributes when the effect runs.
        if (effectMethod(source, resolveConst(source, call.callee)) === "withSpan") {
          const options = call.arguments[1];
          if (options && options.type !== "SpreadElement") {
            const callback = resolveConst(source, options);
            if (isFunction(callback) &&
                returnedExpressions(callback).some((value) => exposed(source, value))) {
              context.report({ node: options, messageId: "leak" });
            }
          }
        }
        for (const arg of call.arguments) {
          if (exposed(source, arg)) context.report({ node: arg, messageId: "leak" });
        }
      },
    };
  },
});

import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";
import { effectMethod } from "../shared/effect-method.ts";
import { keyName, resolveIdentifier } from "../shared/effect-modules.ts";
import { resolveValue, staticField } from "../shared/static-options.ts";
import { resolveConst } from "../shared/static-values.ts";

function unlimited(
  source: SourceCode,
  value: ESTree.Expression,
  implicit: boolean,
  seen = new Set<ESTree.Node>(),
): boolean {
  if (seen.has(value)) return false;
  seen.add(value);
  switch (value.type) {
    case "TemplateLiteral":
      return value.expressions.length === 0 && value.quasis[0].value.cooked === "unbounded";
    case "Literal":
      return (
        value.value === "unbounded" ||
        value.value === Infinity ||
        (implicit && value.value === null)
      );
    case "Identifier":
      return (
        (value.name === "Infinity" || (implicit && value.name === "undefined")) &&
        !resolveIdentifier(source, value)?.defs.length
      );
    case "MemberExpression":
      return (
        value.object.type === "Identifier" &&
        !resolveIdentifier(source, value.object)?.defs.length &&
        ((value.object.name === "Number" && keyName(value.property) === "POSITIVE_INFINITY") ||
         (value.object.name === "globalThis" && keyName(value.property) === "Infinity")) &&
        (!value.computed || value.property.type === "Literal")
      );
    case "UnaryExpression":
      return (
        (implicit && value.operator === "void") ||
        (value.operator === "+" &&
          unlimited(source, resolveConst(source, value.argument), false, seen))
      );
    case "ConditionalExpression":
      return (
        unlimited(source, resolveConst(source, value.consequent), implicit, seen) ||
        unlimited(source, resolveConst(source, value.alternate), implicit, seen)
      );
    default:
      return false;
  }
}

const capacities = new Set(["bounded", "dropping", "sliding", "makeAtomicBounded"]);
const buffers = new Set([
  "buffer",
  "bufferArray",
  "toQueue",
  "toQueueArray",
  "broadcast",
  "broadcastN",
  "share",
  "partition",
  "partitionQueue",
  "partitionEffect",
  "toPubSub",
  "toPubSubTake",
  "toPubSubArray",
]);

const replayBuffers = new Set([
  "broadcast",
  "broadcastN",
  "share",
  "toPubSub",
  "toPubSubTake",
  "toPubSubArray",
]);

const sizedBuffers = new Set([
  "bind",
  "bindEffect",
  "flatMap",
  "flatten",
  "groupBy",
  "groupByKey",
  "mergeAll",
  "switchMap",
]);

// Only Queue.make and callback adapters default to an infinite queue.
function unbounded(
  source: SourceCode,
  arg: ESTree.Argument | undefined,
  field: "capacity" | "bufferSize" | "replay",
  implicit = false,
  event = false,
  seen = new Set<ESTree.Node>(),
  before = arg?.range[0] ?? 0,
): boolean {
  if (!arg) return implicit;
  if (arg.type === "SpreadElement") return false;
  const options = resolveValue(source, arg);
  if (seen.has(options)) return false;
  seen.add(options);
  if (options.type === "ConditionalExpression") {
    return (
      unbounded(source, options.consequent, field, implicit, event, seen, before) ||
      unbounded(source, options.alternate, field, implicit, event, seen, before)
    );
  }
  if (options.type !== "ObjectExpression") {
    if (field === "bufferSize" && options.type === "Literal" && typeof options.value === "boolean")
      return true;
    return unlimited(source, options, implicit);
  }
  if (event) {
    // A one-shot listener can enqueue at most one item.
    const once = staticField(source, options, "once", before);
    const flag = once && resolveValue(source, once);
    if (flag?.type === "Literal" && flag.value === true) return false;
  }
  const limit = staticField(source, options, field, before);
  if (limit === null) return implicit;
  return !!limit && unlimited(source, resolveValue(source, limit), implicit);
}

export const noUnboundedBuffer = defineRule({
  meta: {
    type: "problem",
    messages: {
      buffer:
        "Set a finite capacity, callback bufferSize or replay limit and choose a backpressure strategy.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(call) {
        const source = context.sourceCode;
        const fn = resolveConst(source, call.callee);
        const queue = effectMethod(source, fn, "Queue");
        const pubsub = effectMethod(source, fn, "PubSub");
        const stream = effectMethod(source, fn, "Stream") ?? effectMethod(source, fn, "Channel");
        const options = call.arguments.at(-1);
        const callback =
          stream === "callback" || stream === "callbackArray" || stream === "fromEventListener";
        const replay = capacities.has(pubsub ?? "") || replayBuffers.has(stream ?? "");
        const inspect =
          queue === "make" || capacities.has(queue ?? pubsub ?? "") || buffers.has(stream ?? "");

        if (
          queue === "unbounded" ||
          pubsub === "unbounded" ||
          pubsub === "makeAtomicUnbounded" ||
          (callback &&
            unbounded(
              source,
              call.arguments[stream === "fromEventListener" ? 2 : 1],
              "bufferSize",
              true,
              stream === "fromEventListener",
            )) ||
          (sizedBuffers.has(stream ?? "") &&
            unbounded(source, options, "bufferSize")) ||
          (replay && unbounded(source, options, "replay")) ||
          (inspect && unbounded(source, options, "capacity", queue === "make"))
        ) {
          context.report({ node: call, messageId: "buffer" });
        }
      },
    };
  },
});

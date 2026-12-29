import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";
import { effectMethod } from "../shared/effect-method.ts";
import {
  keyName,
  resolveIdentifier,
  returnedExpressions,
} from "../shared/effect-modules.ts";
import { selection } from "../shared/static-fields.ts";
import { resolveValue, staticField } from "../shared/static-options.ts";
import { resolveConst } from "../shared/static-values.ts";
import { exposed, exposedStep, localCallback } from "../shared/redacted.ts";

const bodies = new Set([
  "text",
  "html",
  "htmlStream",
  "json",
  "jsonUnsafe",
  "urlParams",
  "raw",
  "formData",
  "uint8Array",
]);

function responseBody(source: SourceCode, fn: ESTree.Expression) {
  return fn.type === "CallExpression"
    ? effectMethod(source, resolveConst(source, fn.callee), "http/HttpServerResponse") ===
        "schemaJson"
    : bodies.has(effectMethod(source, fn, "http/HttpServerResponse") ?? "");
}

// HttpBody constructors are also used for outgoing requests. Treat them as
// response data only when their result is explicitly attached to a response.
function exposesBody(source: SourceCode, body: ESTree.Argument) {
  if (body.type === "SpreadElement") return false;
  let value = resolveValue(source, body);
  if (value.type === "YieldExpression" && value.delegate && value.argument)
    value = resolveValue(source, value.argument);
  if (value.type !== "CallExpression") return exposed(source, value);
  const fn = resolveConst(source, value.callee);
  const method = effectMethod(source, fn, "http/HttpBody");
  const encoded = fn.type === "CallExpression" &&
    effectMethod(source, resolveConst(source, fn.callee), "http/HttpBody") === "jsonSchema";
  if (encoded || (method && (bodies.has(method) || method === "formDataRecord"))) {
    const data = value.arguments[0];
    return !!data && exposed(source, data);
  }
  return exposed(source, value);
}

function sink(source: SourceCode, fn: ESTree.Expression) {
  if (responseBody(source, fn)) return "response";
  const field = selection(source, fn);
  if (field?.key === "make") {
    const error = taggedError(source, field.object);
    if (
      error &&
      !error.body.body.some(
        (member) =>
          "static" in member && member.static && "key" in member && keyName(member.key) === "make",
      )
    )
      return "failure";
  }
  const method = effectMethod(source, fn);
  if (method === "fail" || method === "die" || method === "failCause") return "failure";
}

function taggedError(source: SourceCode, callee: ESTree.Expression) {
  const name = resolveConst(source, callee);
  if (name.type !== "Identifier") return false;
  const declaration = resolveIdentifier(source, name)?.defs[0]?.node;
  if (declaration?.type !== "ClassDeclaration") return false;
  const base = declaration.superClass;
  if (base?.type !== "CallExpression") return false;
  const fn = base.callee;
  return (
    (effectMethod(source, resolveConst(source, fn), "Data") === "TaggedError" ||
      (fn.type === "CallExpression" &&
        effectMethod(source, resolveConst(source, fn.callee), "Schema") === "TaggedError")) &&
    declaration
  );
}

function leaksFailure(source: SourceCode, arg: ESTree.Argument): boolean {
  if (arg.type === "SpreadElement") return false;
  const value = resolveValue(source, arg);
  // A local tagged error is checked once at its construction site.
  if (value.type === "NewExpression") {
    return (
      !taggedError(source, value.callee) && value.arguments.some((item) => exposed(source, item))
    );
  }
  return exposed(source, arg);
}

function failureMapper(source: SourceCode, method: string, arg: ESTree.Expression) {
  const key = failureOptions.get(method);
  if (!key) return arg;
  return staticField(source, resolveValue(source, arg), key, arg.range[0]);
}

const failureOptions = new Map([
  ["try", "catch"],
  ["tryPromise", "catch"],
  ["mapBoth", "onFailure"],
  ["mapBothEager", "onFailure"],
]);
const lazyFailures = new Set([
  ...failureOptions.keys(), "failSync", "failCauseSync", "mapError", "mapErrorEager",
]);

export const noRedactedOutput = defineRule({
  meta: {
    type: "problem",
    messages: {
      failure: "Redacted.value exposes a secret in a failure. Keep the wrapper or omit the field.",
      response: "Redacted.value exposes a secret in a response body. Send a public value instead.",
    },
  },
  createOnce(context) {
    return {
      TaggedTemplateExpression(node) {
        const source = context.sourceCode;
        const tag = effectMethod(source, resolveConst(source, node.tag), "http/HttpServerResponse");
        if (
          (tag === "html" || tag === "htmlStream") &&
          node.quasi.expressions.some((arg) => exposed(source, arg))
        ) {
          context.report({ node, messageId: "response" });
        }
      },
      NewExpression(node) {
        const source = context.sourceCode;
        if (
          taggedError(source, node.callee) &&
          node.arguments.some((arg) => exposed(source, arg))
        ) {
          context.report({ node, messageId: "failure" });
        }
      },
      CallExpression(node) {
        const source = context.sourceCode;
        const fn = resolveConst(source, node.callee);
        const response = effectMethod(source, fn, "http/HttpServerResponse");
        if (response === "setBody" || response === "setBodyKeepHeaders") {
          const body = node.arguments.at(-1);
          if (body && exposesBody(source, body)) context.report({ node: body, messageId: "response" });
          return;
        }
        const method = effectMethod(source, fn);
        if (method && lazyFailures.has(method)) {
          const arg = node.arguments.at(-1);
          if (!arg || arg.type === "SpreadElement") return;
          const mapper = failureMapper(source, method, arg);
          if (!mapper) return;
          const callback = localCallback(source, mapper);
          const unwraps = effectMethod(source, resolveValue(source, mapper), "Redacted") === "value";
          if (
            unwraps ||
            (callback && returnedExpressions(callback).some((value) => leaksFailure(source, value)))
          ) {
            context.report({ node: mapper, messageId: "failure" });
          }
          return;
        }

        const messageId = sink(source, fn);
        if (messageId) {
          // The options argument may carry an intentional authentication cookie.
          const body = node.arguments[0];
          if (
            body &&
            (messageId === "failure" ? leaksFailure(source, body) : exposed(source, body))
          ) {
            context.report({ node: body, messageId });
          }
          return;
        }
        const step = exposedStep(source, node, (f) => !!sink(source, f));
        if (step) {
          const kind = sink(source, resolveConst(source, step));
          if (kind) context.report({ node: step, messageId: kind });
        }
      },
    };
  },
});

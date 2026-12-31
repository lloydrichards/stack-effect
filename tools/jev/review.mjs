import { parseSync, Visitor } from "oxc-parser";
import rules from "./rules.json";

const testPath =
  /\/(?:test|tests|e2e|stories|__tests__)\/|\.(?:test|spec)\.[cm]?tsx?$/u;

export const eligible = (path) =>
  /^(?:apps|catalogs|packages)\/[^/]+\/(?:src|app|scripts|test|tests|e2e|stories)\/.+\.[cm]?tsx?$/u.test(
    path,
  ) &&
  !/\/(?:fixtures?|__fixtures__|templates|generated|node_modules)\/|\.(?:fixture|generated|gen|d)\.[cm]?tsx?$/u.test(
    path,
  );

export const selectRules = (id) => {
  if (!id) return rules;
  const selected = rules.filter((rule) => rule.id === id);

  if (!selected.length) throw new Error("Unknown JEV rule " + id);

  return selected;
};

const coverage = (lines, first, last) =>
  lines === "all"
    ? [first, "all"]
    : Array.from(lines)
        .filter((line) => line >= first && line <= last)
        .sort((a, b) => a - b);

const positions = (text) => {
  const starts = [0];

  for (const match of text.matchAll(/\n/gu)) starts.push(match.index + 1);

  return (offset) => {
    let lo = 0;
    let hi = starts.length;

    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);

      if (starts[mid] <= offset) lo = mid;
      else hi = mid;
    }

    return { line: lo + 1, column: offset - starts[lo] + 1 };
  };
};

const implementation = (value) => {
  if (value?.type !== "CallExpression") return value;

  const { callee } = value;
  const target = callee.type === "CallExpression" ? callee.callee : callee;

  if (
    target.type === "MemberExpression" &&
    ["fn", "fnUntraced"].includes(target.property.name)
  )
    return value.arguments[0];
};

// Visit children first so comments inside callbacks belong to them alone.
const consumeComments = (remaining, node) => {
  let found = false;

  for (const comment of remaining) {
    if (comment.start >= node.start && comment.end <= node.end) {
      remaining.delete(comment);
      found = true;
    }
  }

  return found;
};

const functionScopes = (path, text, lines, nested) => {
  const { program, errors, comments } = parseSync(path, text);

  if (errors.length) throw new Error("Cannot parse " + path);
  const position = positions(text);
  const bindings = new Map();
  const scopes = [];
  const bodies = [];
  const remaining = new Set(comments);

  const bind = (node) => {
    const value = implementation(node.init ?? node.value);

    if (value) bindings.set(value.start, node);
  };

  const recordBodies = (node, name) => {
    // The visitor exits children first. Avoid anchoring outer advice inside a callback.
    const children = bodies.filter(
      (body) => body.start > node.start && body.end <= node.end,
    );

    if (children.length)
      nested[name] = children.map((body) => {
        const first = position(body.start);
        const last = position(body.end - 1);

        return [first.line, last.line, first.column - 1, last.column];
      });
    bodies.push(node.body);
  };

  const visit = (node) => {
    if (!node.body) return;

    const commented = consumeComments(remaining, node);
    const binding = bindings.get(node.start);
    const start = position(binding?.start ?? node.start);
    const end = position((binding?.end ?? node.end) - 1);
    const changed = coverage(lines, start.line, end.line);

    if (!changed.length) return;

    const name = `${start.line}:${start.column}-${end.line}:${end.column}`;

    if (nested) recordBodies(node, name);
    const named = binding !== undefined || Boolean(node.id);

    const typed = node.params.some((param) => param.typeAnnotation);
    scopes.push({ name, changed, named, commented, typed });
  };

  new Visitor({
    VariableDeclarator: bind,
    MethodDefinition: bind,
    Property: bind,
    PropertyDefinition: bind,
    "FunctionDeclaration:exit": visit,
    "FunctionExpression:exit": visit,
    "ArrowFunctionExpression:exit": visit,
  }).visit(program);

  return scopes;
};

const applies = (rule, scope) => {
  if (rule.id.endsWith("/mysterious-name")) return scope.named;

  if (rule.id.endsWith("/primitive-obsession"))
    return scope.named || scope.typed;

  if (rule.id.endsWith("/comments")) return scope.commented;

  return true;
};

const digest = (value) =>
  new Bun.CryptoHasher("sha256").update(value).digest("hex");

export const questions = (path, text, lines, selected, nested) => {
  const changed = coverage(lines, 1, text.split("\n").length);

  if (!changed.length || !text.trim()) return [];
  const test = testPath.test(path);
  const revision = digest(text);

  const item = ({ id, cutoff, target, question }, scope, anchor) => ({
    id: digest(
      JSON.stringify([
        path,
        revision,
        { id, cutoff, target, question },
        scope,
        anchor,
      ]),
    ),
    path,
    line: anchor[0],
    scope,
    rule: id,
    question,
    cutoff,
  });

  const batch = selected
    .filter((r) => r.target === (test ? "test" : "file"))
    .map((r) => item(r, "file", changed));

  const local = selected.filter((r) => r.target === "function");

  if (test || !local.length) return batch;

  for (const scope of functionScopes(path, text, lines, nested)) {
    for (const rule of local.filter((r) => applies(r, scope)))
      batch.push(item(rule, scope.name, scope.changed));
  }

  return batch;
};

export const review = (batch, answers) => {
  if (!Array.isArray(answers))
    throw new Error("Expected a JSON array of scores.");
  const remaining = new Map(batch.map((q) => [q.id, q]));
  const findings = [];

  for (const { id, probability } of answers) {
    const question = remaining.get(id);

    if (!question) throw new Error("Unknown, duplicate or stale JEV answer.");

    if (!Number.isFinite(probability) || probability < 0 || probability > 1)
      throw new Error("Expected a probability between 0 and 1.");
    remaining.delete(id);

    if (probability >= question.cutoff)
      findings.push({ ...question, probability, severity: "warning" });
  }

  return {
    total: batch.length,
    answered: answers.length,
    findings,
    unanswered: [...remaining.values()],
  };
};

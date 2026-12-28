// Adapted from effect-atproto's service key policy using the repository's Oxc parser.
import * as Predicate from "effect/Predicate";
import { parseSync } from "oxc-parser";

const factories = ["Service", "Reference"];

const importedFactories = ({ moduleRequest, entries }) =>
  entries.flatMap(({ isType, importName, localName }) => {
    if (isType) return [];

    const local = localName.value;
    const namespace = importName.kind === "NamespaceObject";

    if (moduleRequest.value === "effect") {
      if (!namespace && importName.name !== "Context") return [];

      const context = namespace ? local + ".Context" : local;

      return factories.map((name) => context + "." + name);
    }

    if (moduleRequest.value !== "effect/Context") return [];

    if (namespace) return factories.map((name) => local + "." + name);

    return factories.includes(importName.name) ? [local] : [];
  });

const literal = (node) => {
  if (node?.type === "Literal" && Predicate.isString(node.value))
    return node.value;

  if (node?.type === "TemplateLiteral" && !node.expressions.length)
    return node.quasis[0].value.cooked;
};

const unwrap = (node) => {
  while (
    [
      "TSAsExpression",
      "TSSatisfiesExpression",
      "ParenthesizedExpression",
    ].includes(node?.type)
  )
    node = node.expression;

  return node;
};

const factoryName = (expression) => {
  const node = unwrap(expression);

  if (node.type === "Identifier") return node.name;

  if (node.type !== "MemberExpression") return;

  const key = node.computed ? literal(node.property) : node.property.name;

  if (key && !key.includes(".")) return factoryName(node.object) + "." + key;
};

const declarations = (statement) => {
  const node = statement.declaration ?? statement;

  if (node.type === "ClassDeclaration")
    return [[node.id?.name ?? "default", node.superClass]];

  if (statement.type === "ExportDefaultDeclaration") return [["default", node]];

  if (node.type !== "VariableDeclaration") return [];

  return node.declarations.flatMap(({ id, init }) =>
    id.type === "Identifier" ? [[id.name, init]] : [],
  );
};

const returned = ({ body }) => {
  if (body.type !== "BlockStatement") return body;

  const [first, ...rest] = body.body;

  if (!rest.length && first?.type === "ReturnStatement") return first.argument;
};

const serviceCall = (value) => {
  const node = unwrap(value);

  if (node?.type === "ClassExpression") return unwrap(node.superClass);

  // Authoring constructs a generic registry with a parameterless factory.
  if (node?.type === "ArrowFunctionExpression" && !node.params.length)
    return unwrap(returned(node));

  return node;
};

export const serviceKeys = (path, source) => {
  const { program, module, errors } = parseSync(path, source);

  if (errors.length)
    throw new Error(`Cannot inspect ${path}: ${errors[0].message}`);

  const names = new Set(module.staticImports.flatMap(importedFactories));

  if (!names.size) return [];

  return program.body.flatMap(declarations).flatMap(([name, value]) => {
    const call = serviceCall(value);

    if (call?.type !== "CallExpression" || !call.arguments.length) return [];

    const callee = unwrap(call.callee);
    const factory = callee.type === "CallExpression" ? callee.callee : callee;

    if (!names.has(factoryName(factory))) return [];

    const argument = call.arguments[0];
    const prefix = source.slice(0, argument.start);
    const line = prefix.split("\n").length;

    return [
      {
        owner: path + "#" + name,
        filename: path,
        line,
        column: argument.start - prefix.lastIndexOf("\n"),
        offset: Buffer.byteLength(prefix),
        length: Buffer.byteLength(source.slice(argument.start, argument.end)),
        key: literal(argument),
      },
    ];
  });
};

export const serviceKeyIssues = (current, previous) => {
  const baseline = new Map(previous.map(({ owner, key }) => [owner, key]));
  const locations = new Map();

  // Report collisions on the new declaration even when Git lists it first.
  const { existing = [], added = [] } = Object.groupBy(
    current,
    ({ owner, key }) => (baseline.get(owner) === key ? "existing" : "added"),
  );

  return [...existing, ...added].flatMap(({ key, owner, ...span }) => {
    const issue = (message) => [{ ...span, message }];

    if (!key?.trim())
      return issue("Give the service a nonempty literal Context key.");

    const first = locations.get(key);

    if (first)
      return [
        {
          ...span,
          first,
          message: `Duplicate Context key "${key}" first declared at ${first.filename}:${first.line}.`,
        },
      ];

    locations.set(key, span);
    const original = baseline.get(owner);

    return original && original !== key
      ? issue(`Preserve Context key "${original}" for ${owner}.`)
      : [];
  });
};

// Generated apps can each own an RpcClient. Find the nearest package even
// for files a finalizer added after the catalog wrote its manifest.
export const catalogKeyIssues = (keys, paths) => {
  const packages = Map.groupBy(keys, ({ filename }) => {
    const parts = filename.split("/");
    parts.pop();

    while (parts.length && !paths.has(parts.join("/") + "/package.json"))
      parts.pop();

    return parts.join("/");
  });

  return Array.from(packages.values()).flatMap((group) =>
    serviceKeyIssues(group, []),
  );
};

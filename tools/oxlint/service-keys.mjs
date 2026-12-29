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
      "TSInstantiationExpression",
      "TSNonNullExpression",
      "TSSatisfiesExpression",
      "ParenthesizedExpression",
    ].includes(node?.type)
  )
    node = node.expression;

  return node;
};

const member = (node, computed) => {
  const key =
    !computed && node.type === "Identifier" ? node.name : literal(node);

  if (key && !key.includes(".")) return key;
};

const factoryName = (expression, aliases) => {
  const node = unwrap(expression);

  if (node?.type === "Identifier") return aliases.get(node.name) ?? node.name;

  if (node?.type !== "MemberExpression") return;

  const key = member(node.property, node.computed);
  const owner = factoryName(node.object, aliases);

  if (key && owner) return owner + "." + key;
};

const bind = (pattern, name, aliases) => {
  // A known Context export is present, so a destructuring fallback is unused.
  if (pattern.type === "AssignmentPattern")
    return bind(pattern.left, name, aliases);

  if (pattern.type === "Identifier") {
    aliases.set(pattern.name, name);

    return;
  }

  if (pattern.type !== "ObjectPattern") return;

  for (const property of pattern.properties) {
    if (property.type !== "Property") continue;
    const key = member(property.key, property.computed);

    if (key) bind(property.value, name + "." + key, aliases);
  }
};

// A call with no arguments can bind the first stage of Context.Service<Self>()("key").
const aliasTarget = (value, aliases, names) => {
  if (value?.type !== "CallExpression") return factoryName(value, aliases);

  if (value.arguments.length) return;
  const name = factoryName(value.callee, aliases);

  if (names.has(name)) return name;
};

// A saved Service<Self>() closes over one class. Each call mutates that class's key.
const rememberBuilder = (builders, id, value) => {
  if (id.type !== "Identifier") return;

  if (value.type === "CallExpression") builders.set(id.name, id.name);
  else if (value.type === "Identifier" && builders.has(value.name))
    builders.set(id.name, builders.get(value.name));
};

// Resolve only top-level immutable aliases.
const factoryAliases = (statements, names) => {
  const aliases = new Map();
  const builders = new Map();

  for (const statement of statements) {
    const node = statement.declaration ?? statement;

    if (node.type !== "VariableDeclaration" || node.kind !== "const") continue;

    for (const { id, init } of node.declarations) {
      const value = unwrap(init);
      const name = aliasTarget(value, aliases, names);

      if (!name) continue;
      bind(id, name, aliases);
      rememberBuilder(builders, id, value);
    }
  }

  return { aliases, builders };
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
  const { aliases, builders } = factoryAliases(program.body, names);

  return program.body.flatMap(declarations).flatMap(([name, value]) => {
    const call = serviceCall(value);

    if (call?.type !== "CallExpression" || !call.arguments.length) return [];

    const callee = unwrap(call.callee);
    const factory = callee.type === "CallExpression" ? callee.callee : callee;

    if (!names.has(factoryName(factory, aliases))) return [];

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
        builder: builders.get(callee.name),
      },
    ];
  });
};

const builderCheck = () => {
  const firstUse = new Map();

  return (filename, builder, key) => {
    if (!builder) return false;
    const id = filename + "#" + builder;

    if (firstUse.has(id)) return firstUse.get(id) !== key;
    firstUse.set(id, key);

    return false;
  };
};

export const serviceKeyIssues = (current, previous) => {
  const baseline = new Map(previous.map(({ owner, key }) => [owner, key]));
  const locations = new Map();
  const reusesBuilder = builderCheck();

  // Report collisions on the new declaration even when Git lists it first.
  const { existing = [], added = [] } = Object.groupBy(
    current,
    ({ owner, key }) => (baseline.get(owner) === key ? "existing" : "added"),
  );

  return [...existing, ...added].flatMap(({ key, owner, builder, ...span }) => {
    const issue = (message) => [{ ...span, message }];

    if (!key?.trim())
      return issue("Give the service a nonempty literal Context key.");

    if (reusesBuilder(span.filename, builder, key))
      return issue(
        "Call Context.Service<Self>() separately for each service. Reusing a builder overwrites its key.",
      );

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

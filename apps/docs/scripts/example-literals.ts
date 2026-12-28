import { Array as Arr, Predicate, type Schema } from "effect";
import type {
  ArrayExpression,
  Expression,
  ObjectExpression,
  Pattern,
  Program,
} from "estree";
import type { Nodes, Root } from "mdast";

type Element = Extract<
  Nodes,
  { type: "mdxJsxFlowElement" | "mdxJsxTextElement" }
>;

const expression = (program: Program | null | undefined) => {
  const first = program?.body[0];

  if (first?.type !== "ExpressionStatement")
    throw new Error("Expected a literal recipe expression");

  return first.expression;
};

const record = (value: Schema.Json): Schema.JsonObject => {
  if (!Predicate.isObjectKeyword(value) || Array.isArray(value))
    throw new Error("Expected a recipe object");

  return Object.fromEntries(Object.entries(value));
};

type Read = (node: Expression | Pattern) => Schema.Json;

const readArray = (node: ArrayExpression, read: Read) => {
  const result: Array<Schema.Json> = [];

  for (const item of node.elements) {
    if (!item) throw new Error("Expected a value in the recipe array");

    if (item.type === "SpreadElement") {
      const values = read(item.argument);

      if (!Arr.isArray<Schema.Json>(values))
        throw new Error("Expected an array to spread");
      result.push(...values);
    } else result.push(read(item));
  }

  return result;
};

const readObject = (node: ObjectExpression, read: Read) => {
  const entries = new Map<string, Schema.Json>();

  for (const prop of node.properties) {
    if (prop.type === "SpreadElement") {
      for (const [key, value] of Object.entries(record(read(prop.argument))))
        entries.set(key, value);
      continue;
    }

    if (prop.computed || prop.kind !== "init" || prop.method)
      throw new Error("Use plain recipe properties");

    const { key } = prop;

    if (key.type === "Identifier") {
      entries.set(key.name, read(prop.value));
      continue;
    }

    if (key.type !== "Literal" || !Predicate.isString(key.value))
      throw new Error("Expected a recipe property name");

    entries.set(key.value, read(prop.value));
  }

  return Object.fromEntries(entries);
};

/** Interpret only data authored on this page. Never import or execute MDX to discover a recipe. */
export const exampleAttributes = (tree: Root) => {
  const declarations = new Map<string, Expression>();

  for (const node of tree.children) {
    if (node.type !== "mdxjsEsm") continue;

    for (const statement of node.data?.estree?.body ?? []) {
      if (statement.type !== "ExportNamedDeclaration") continue;
      const declaration = statement.declaration;

      if (
        declaration?.type !== "VariableDeclaration" ||
        declaration.kind !== "const"
      )
        continue;

      for (const { id, init } of declaration.declarations) {
        if (id.type === "Identifier" && init) declarations.set(id.name, init);
      }
    }
  }

  const locals = new Map<string, Schema.Json>();

  const read: Read = (node) => {
    if (node.type === "Literal") {
      if (
        node.value === null ||
        Predicate.isString(node.value) ||
        Predicate.isNumber(node.value) ||
        Predicate.isBoolean(node.value)
      )
        return node.value;
    }

    if (node.type === "Identifier") {
      const local = locals.get(node.name);

      if (local !== undefined) return local;
      const init = declarations.get(node.name);

      if (!init) throw new Error(`Use a local export const for ${node.name}`);
      declarations.delete(node.name);
      const value = read(init);
      locals.set(node.name, value);

      return value;
    }

    if (
      node.type === "MemberExpression" &&
      !node.computed &&
      node.property.type === "Identifier" &&
      node.object.type !== "Super"
    ) {
      const object = record(read(node.object));
      const value = object[node.property.name];

      if (value === undefined || !Object.hasOwn(object, node.property.name))
        throw new Error(`Unknown recipe property ${node.property.name}`);

      return value;
    }

    if (node.type === "ArrayExpression") return readArray(node, read);

    if (node.type === "ObjectExpression") return readObject(node, read);

    throw new Error(
      `Unsupported ${node.type}. Use literals or local recipe declarations`,
    );
  };

  return (element: Element) => {
    const props = new Map<string, Schema.Json>();

    for (const attr of element.attributes) {
      if (attr.type === "mdxJsxExpressionAttribute") {
        for (const [name, value] of Object.entries(
          record(read(expression(attr.data?.estree))),
        ))
          props.set(name, value);
      } else {
        const value = attr.value;
        props.set(
          attr.name,
          Predicate.isNullish(value) || Predicate.isString(value)
            ? (value ?? true)
            : read(expression(value.data?.estree)),
        );
      }
    }

    return Object.fromEntries(props);
  };
};

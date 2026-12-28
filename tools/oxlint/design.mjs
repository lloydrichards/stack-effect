import { project } from "@shadcn/lint";
import * as Predicate from "effect/Predicate";

const colorUtility =
  /^(?:.*:)?!?(?:accent|bg|border(?:-[trblxyse]|-[bi][se])?|caret|decoration|divide|drop-shadow|fill|from|inset-ring|inset-shadow|outline|placeholder|ring(?:-offset)?|shadow|stroke|text(?:-shadow)?|to|via)-(.+?)!?$/;

const namedColors = new Set(["current", "inherit", "transparent"]);

const explicitColor =
  /^(?:\[color:|\[#|\[(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color|color-mix)\(|\((?:color:|--color-))/;

const classFunctions = new Set([
  "cn",
  "clsx",
  "cx",
  "classNames",
  "twMerge",
  "twJoin",
]);

const constantInitializer = (node, sourceCode) => {
  let scope = sourceCode.getScope(node);

  while (scope && !scope.set.has(node.name)) scope = scope.upper;
  const [definition] = scope?.set.get(node.name)?.defs ?? [];

  return definition?.parent?.kind === "const" ? definition.node.init : null;
};

const classOperands = {
  JSXExpressionContainer: (node) => [node.expression],
  ConditionalExpression: (node) => [node.consequent, node.alternate],
  LogicalExpression: (node) =>
    node.operator === "&&" ? [node.right] : [node.left, node.right],
  CallExpression: (node) =>
    classFunctions.has(node.callee.name) ? node.arguments : [],
  ArrayExpression: (node) => node.elements,
  ObjectExpression: (node) =>
    node.properties
      .filter((property) => property.type === "Property")
      .filter(
        (property) => property.computed || property.key.type === "Literal",
      )
      .map((property) => property.key),
  Identifier: (node, sourceCode) => [constantInitializer(node, sourceCode)],
};

const templateStrings = (node) =>
  node.quasis.map((quasi, index) => {
    const value = quasi.value.cooked ?? "";
    // Ignore tokens that touch an interpolation. Their class is incomplete.
    const start = index === 0 ? value : value.replace(/^\S*/, "");

    return [quasi, quasi.tail ? start : start.replace(/\S*$/, "")];
  });

const classStrings = function* (node, sourceCode, visited) {
  if (Predicate.isNullish(node) || visited.has(node)) return;
  visited.add(node);

  if (node.type === "Literal" && Predicate.isString(node.value)) {
    yield [node, node.value];

    return;
  }

  if (node.type === "TemplateLiteral") {
    yield* templateStrings(node);

    return;
  }

  for (const expression of classOperands[node.type]?.(node, sourceCode) ?? []) {
    yield* classStrings(expression, sourceCode, visited);
  }
};

const setsColor = (token, themeColors) => {
  const value = token.match(colorUtility)?.[1];

  if (!value) return false;
  const name = value.split("/", 1)[0];

  return (
    themeColors.has(name) || namedColors.has(name) || explicitColor.test(value)
  );
};

export default {
  meta: { name: "design" },
  rules: {
    "color-classes": {
      meta: {
        type: "suggestion",
        docs: {
          description: "Keep Recipe Builder color in shared UI components.",
        },
      },
      create: (context) => {
        const themeColors =
          project.colorTokensFor(context.filename) ?? new Set();

        const visited = new Set();

        return {
          JSXAttribute: (node) => {
            if (!/(?:^className$|ClassName$)/.test(node.name.name)) return;

            for (const [location, classes] of classStrings(
              node.value,
              context.sourceCode,
              visited,
            )) {
              const colors = [
                ...new Set(
                  classes
                    .split(/\s+/)
                    .filter((token) => setsColor(token, themeColors)),
                ),
              ];

              if (!colors.length) continue;
              context.report({
                node: location,
                message: `Use a shared component or variant to own the color treatment for ${colors.join(", ")}.`,
              });
            }
          },
        };
      },
    },
  },
};

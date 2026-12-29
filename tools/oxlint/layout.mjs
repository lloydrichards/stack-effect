// Repository layout and test registration rules that oxlint lacks.
import path from "node:path";
import * as Predicate from "effect/Predicate";

// Every file name Vitest would collect as a test, plus shared fixtures.
const testOrFixture = /\.(test|spec|fixture)\.[cm]?[jt]sx?$/;

const story = /\.stories\.[cm]?[jt]sx?$/;

// Match against the path inside the repository, so a checkout that itself
// sits under a `src/` directory does not trip the rule.
const repositoryPath = (filename, cwd) =>
  path.relative(cwd, filename).split(path.sep).join("/");

// Adapted from effect-atproto's internal-exports rule (b1cc3bb2).
const internalTag = /^[\t ]*\*?[\t ]*@internal(?=\s|$)/mu;

const requireInternalJsdoc = {
  meta: {
    type: "problem",
    messages: {
      missing: "Mark this internal export with JSDoc containing @internal.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    const tagged = (node) => {
      const comment = sourceCode.getCommentsBefore(node).at(-1);
      const previous = sourceCode.getTokenBefore(node)?.loc.end.line ?? 0;

      return (
        comment?.type === "Block" &&
        comment.value.startsWith("*") &&
        comment.loc.start.line > previous &&
        internalTag.test(comment.value)
      );
    };

    const documented = ({ type, node, parent }) => {
      if (type === "ImportBinding") return true;

      const declaration = type === "Variable" ? (parent ?? node) : node;

      return tagged(
        declaration.parent?.type === "ExportNamedDeclaration"
          ? declaration.parent
          : declaration,
      );
    };

    const check = (node, value) => {
      if (tagged(node)) return;

      if (value?.type === "Identifier") {
        const binding = sourceCode.getScope(value).set.get(value.name);

        const typeOnly =
          node.exportKind === "type" || node.parent?.exportKind === "type";

        const exposed = binding?.defs.filter(
          (def) => !typeOnly || def.isTypeDefinition,
        );

        if (exposed?.length && exposed.every(documented)) return;
      }

      context.report({ node, messageId: "missing" });
    };

    return {
      ExportNamedDeclaration(node) {
        if (node.source || tagged(node)) return;

        if (node.declaration) {
          context.report({ node, messageId: "missing" });

          return;
        }

        for (const specifier of node.specifiers)
          check(specifier, specifier.local);
      },
      ExportDefaultDeclaration: (node) => check(node, node.declaration),
      TSExportAssignment: (node) => check(node, node.expression),
    };
  },
};

// Vitest's native duplicate-title rule does not recognize @effect/vitest testers.
const effectTest =
  /^(?:it\.)?(?:(?:effect|live)(?:\.(?:skip|only|fails|prop))?|prop)$/u;

const plainTest =
  /^(?:it|test)(?:\.(?:skip|only|fails|concurrent|sequential))*$/u;

const staticTitle = (node) => {
  if (node?.type === "Literal" && Predicate.isString(node.value))
    return node.value;

  if (node?.type === "TemplateLiteral" && !node.expressions.length)
    return node.quasis[0].value.cooked;
};

const definition = (node, sourceCode) => {
  let scope = sourceCode.getScope(node);

  while (scope && !scope.set.has(node.name)) scope = scope.upper;

  const [def] = scope?.set.get(node.name)?.defs ?? [];

  return def;
};

const importedPath = (def, names) => {
  if (def.node.type === "ImportNamespaceSpecifier") return names.join(".");

  if (def.node.type === "ImportSpecifier")
    return [def.node.imported.name ?? def.node.imported.value, ...names].join(
      ".",
    );
};

const conditionalTest = /\.(?:skipIf|runIf)$/u;

const testerPath = (def, names, parameters) => {
  const tester = parameters.get(def?.name);

  if (tester) return [tester, ...names].join(".");

  const source = def?.parent?.source?.value;

  if (source !== "@effect/vitest" && source !== "vitest") return;

  const key = importedPath(def, names);

  if (source === "vitest" && !plainTest.test(key?.replace(conditionalTest, "")))
    return;

  return key;
};

const memberKey = (node, computed) =>
  !computed && node.type === "Identifier" ? node.name : staticTitle(node);

const effectVitestPath = (node, sourceCode, parameters) => {
  const names = [];

  while (node.type === "MemberExpression") {
    const key = memberKey(node.property, node.computed);

    if (!key) return;
    names.unshift(key);
    node = node.object;
  }

  if (node.type !== "Identifier") return;

  return testerPath(definition(node, sourceCode), names, parameters);
};

const suiteCall = (key, curried) =>
  curried ? key === "layer" || key === "it.layer" : key === "describeWrapped";

const bindTester = (parameter, parameters, path = "it") => {
  if (parameter?.type === "Identifier") parameters.set(parameter, path);

  if (parameter?.type !== "ObjectPattern") return;

  for (const property of parameter.properties) {
    if (property.type !== "Property") continue;

    const key = memberKey(property.key, property.computed);

    if (key) bindTester(property.value, parameters, path + "." + key);
  }
};

// Opposite arms of one conditional cannot register tests together.
const branches = (node, scope) => {
  const path = new Map();

  for (
    let child = node;
    child !== scope.block && child.parent;
    child = child.parent
  ) {
    const parent = child.parent;

    if (
      parent.type !== "IfStatement" &&
      parent.type !== "ConditionalExpression"
    )
      continue;

    if (child !== parent.test) path.set(parent, child);
  }

  return path;
};

const canRunTogether = (left, right) => {
  for (const [condition, arm] of left) {
    if (right.has(condition) && right.get(condition) !== arm) return false;
  }

  return true;
};

const noDuplicateEffectTestTitle = {
  meta: {
    type: "problem",
    messages: {
      duplicate: "Give each test in this suite a distinct title.",
    },
  },
  create({ sourceCode, report }) {
    const titles = new WeakMap();
    const parameters = new WeakMap();
    const anonymousLayers = new WeakMap();

    const suiteScope = (node) => {
      const scope = sourceCode.getScope(node).variableScope;

      return anonymousLayers.get(scope.block) ?? scope;
    };

    const registration = (node) => {
      const { callee } = node;
      const curried = callee.type === "CallExpression";

      const key = effectVitestPath(
        curried ? callee.callee : callee,
        sourceCode,
        parameters,
      );

      if (!key) return;

      if (suiteCall(key, curried)) {
        const callback = node.arguments.at(-1);
        bindTester(callback?.params?.[0], parameters);

        // Only a named layer introduces a Vitest describe block.
        if (node.arguments.length === 1)
          anonymousLayers.set(callback, suiteScope(node));

        return;
      }

      if (!curried) return key;

      if (conditionalTest.test(key)) return key.slice(0, key.lastIndexOf("."));
    };

    return {
      CallExpression(node) {
        const key = registration(node);

        if (!key) return;

        const effect = effectTest.test(key);

        if (!effect && !plainTest.test(key)) return;

        const [name] = node.arguments;
        const title = staticTitle(name);

        if (title === undefined) return;

        const scope = suiteScope(node);
        const seen = titles.get(scope) ?? new Map();

        const registrations = seen.get(title) ?? [];
        const path = branches(node, scope);

        // Leave pairs of plain it/test calls to vitest/no-identical-title.
        if (
          registrations.some(
            (previous) =>
              (effect || previous.effect) &&
              canRunTogether(previous.path, path),
          )
        ) {
          report({ node: name, messageId: "duplicate" });
        }

        registrations.push({ effect, path });
        seen.set(title, registrations);
        titles.set(scope, seen);
      },
    };
  },
};

// Native CommonJS rules skip a require binding created by Node's ESM bridge.
const nodeModule = (name) => name === "node:module" || name === "module";

const noCreateRequire = {
  meta: {
    type: "problem",
    messages: {
      bridge:
        "Use ES module imports instead of creating a local require function.",
    },
  },
  create({ sourceCode, report }) {
    return {
      ImportSpecifier(node) {
        if (node.importKind === "type" || node.parent.importKind === "type")
          return;
        const key = node.imported.name ?? node.imported.value;

        if (key === "createRequire" && nodeModule(node.parent.source.value))
          report({ node, messageId: "bridge" });
      },
      VariableDeclarator({ id, init }) {
        if (id.type !== "ObjectPattern" || init?.type !== "Identifier") return;

        const binding = definition(init, sourceCode);

        if (!nodeModule(binding?.parent?.source?.value)) return;

        for (const property of id.properties) {
          if (
            property.type === "Property" &&
            memberKey(property.key, property.computed) === "createRequire"
          )
            report({ node: property, messageId: "bridge" });
        }
      },
      MemberExpression(node) {
        if (node.object.type !== "Identifier") return;

        const key = memberKey(node.property, node.computed);

        if (key !== "createRequire") return;
        const binding = definition(node.object, sourceCode);

        if (nodeModule(binding?.parent?.source?.value))
          report({ node, messageId: "bridge" });
      },
    };
  },
};

export default {
  meta: { name: "layout" },
  rules: {
    "no-create-require": noCreateRequire,
    "no-duplicate-effect-test-title": noDuplicateEffectTestTitle,
    "require-internal-jsdoc": requireInternalJsdoc,
    "no-src-tests": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Keep tests and fixtures in the package's test/ directory, outside src/.",
        },
      },
      create: (context) => ({
        Program: (node) => {
          const file = repositoryPath(
            context.filename,
            context.cwd ?? process.cwd(),
          );

          if (/(^|\/)src\//.test(file) && testOrFixture.test(file)) {
            context.report({
              node,
              message:
                "Move tests to test/ and fixtures to test/fixtures/, outside src/.",
            });
          }
        },
      }),
    },
    "stories-dir": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Keep Storybook stories in the workspace's stories/ directory, beside src/ and test/.",
        },
      },
      create: (context) => ({
        Program: (node) => {
          const file = repositoryPath(
            context.filename,
            context.cwd ?? process.cwd(),
          );

          if (story.test(file) && !/(^|\/)stories\//.test(file)) {
            context.report({
              node,
              message:
                "Move stories to stories/, mirroring the source path they cover.",
            });
          }
        },
      }),
    },
  },
};

// Repository layout rules that oxlint has no built-in rule for.
import path from "node:path";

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

export default {
  meta: { name: "layout" },
  rules: {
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

import { relative, resolve, sep, posix } from "node:path";
import { defineRule, type ESTree } from "@oxlint/plugins";
import { resolveIdentifier } from "../shared/effect-modules.ts";
import { resolveConst } from "../shared/static-values.ts";

// Test imports are a stronger signal than naming conventions. A service
// that fronts an external system can legitimately export a layerTest.
const runner =
  /^(?:@effect\/vitest|vitest|node:test|bun:test|@jest\/globals|@playwright\/test)(?:\/|$)/u;
const directory = /(?:^|\/)(?:tests?|__tests__|e2e)(?:\/|$)/u;
const fixture = /\.(?:test|spec|fixture)(?:\.[cm]?[jt]sx?)?$/u;

const testDependency = (specifier: string) => {
  const path = specifier.split(/[?#]/u, 1)[0];
  if (!/^\.\.?\//u.test(path)) return runner.test(path);
  const normalized = posix.normalize(path);
  return directory.test(normalized) || fixture.test(normalized);
};

export const noTestCodeInSrcRule = defineRule({
  meta: {
    type: "problem",
    messages: {
      testImport:
        "Keep {{name}} in the test suite. Move shared production code into a source module.",
    },
  },
  create(context) {
    const file = relative(context.cwd, resolve(context.cwd, context.filename)).split(sep).join("/");
    if (!/(?:^|\/)(?:src|app)\//u.test(file) || directory.test(file) || fixture.test(file))
      return {};

    const check = (source: ESTree.Expression) => {
      const value = resolveConst(context.sourceCode, source);
      const name =
        value.type === "Literal"
          ? value.value
          : value.type === "TemplateLiteral" && !value.expressions.length
            ? value.quasis[0].value.cooked
            : null;
      if (typeof name === "string" && testDependency(name)) {
        context.report({ node: source, messageId: "testImport", data: { name } });
      }
    };

    return {
      ImportDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      ExportNamedDeclaration(node) {
        if (node.source) check(node.source);
      },
      ExportAllDeclaration: (node) => check(node.source),
      TSImportType: (node) => check(node.source),
      TSExternalModuleReference: (node) => check(node.expression),
      CallExpression(node) {
        const { callee, arguments: args } = node;
        if (callee.type !== "Identifier" || callee.name !== "require" || args.length !== 1) return;
        if (resolveIdentifier(context.sourceCode, callee)?.defs.length) return;
        if (args[0].type !== "SpreadElement") check(args[0]);
      },
    };
  },
});

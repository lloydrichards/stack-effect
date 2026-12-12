{{stack:#if effectOxlint}}import { effectNative, recommended, strict } from "@effect/tsgo/oxlint-presets";
{{stack:/if}}import { defineConfig } from "oxlint";

export default defineConfig({
  {{stack:#if effectOxlint}}extends: [recommended, effectNative, strict],
  {{stack:/if}}options: {
    denyWarnings: true,
  },
  rules: {
    {{stack:#if effectOxlint}}"effecttsgo/run-effect-inside-effect": "error",
    "effecttsgo/try-catch-in-effect-gen": "error",
    "effecttsgo/leaking-requirements": "error",
    "effecttsgo/layer-merge-all-with-dependencies": "error",
    "typescript/no-unnecessary-condition": ["error", { allowConstantLoopConditions: "only-allowed-literals" }],
    {{stack:/if}}"typescript/consistent-return": "off",
    "typescript/consistent-type-imports": [
      "error",
      {
        fixStyle: "inline-type-imports",
      },
    ],
    "typescript/no-import-type-side-effects": "error",
    "import/no-duplicates": "error",
    "import/no-self-import": "error",
    "import/no-empty-named-blocks": "error",
    "typescript/no-unnecessary-type-assertion": "error",
    "typescript/no-unnecessary-type-constraint": "error",
    "typescript/no-useless-empty-export": "error",
    "eslint/no-console": "error",
    "eslint/no-var": "error",
    "eslint/no-useless-constructor": "error",
    "unicorn/no-abusive-eslint-disable": "error",
    "eslint/no-unneeded-ternary": "error",
    "eslint/no-useless-concat": "error",
    "oxc/misrefactored-assign-op": "error",
    "unicorn/prefer-array-flat-map": "error",
    "unicorn/no-accessor-recursion": "error",
    "oxc/no-map-spread": "off",
    "eslint/object-shorthand": "off",
    "eslint/no-shadow": "off",
    "eslint/no-unused-vars": "off",
    "eslint/require-yield": "off",
    "eslint/no-fallthrough": "off",
    "eslint/no-await-in-loop": "off",
    "unicorn/no-new-array": "off",
    "unicorn/consistent-function-scoping": "off",
    "unicorn/no-array-sort": "off",
    "unicorn/no-array-reverse": "off",
    "unicorn/require-post-message-target-origin": "off",
    "unicorn/prefer-add-event-listener": "off",
    "unicorn/prefer-set-has": "off",
    "no-underscore-dangle": "off",
    "typescript/no-explicit-any": "error",
    "typescript/no-empty-interface": "off",
    "typescript/ban-ts-comment": "off",
    "typescript/no-namespace": "off",
    "typescript/no-non-null-assertion": "error",
    "typescript/no-dynamic-delete": "off",
    "typescript/no-invalid-void-type": "off",
    "typescript/no-unsafe-function-type": "off",
    "typescript/unified-signatures": "off",
    "typescript/no-empty-object-type": "off",
    "typescript/no-confusing-non-null-assertion": "off",
    "typescript/array-type": [
      "error",
      {
        default: "generic",
        readonly: "generic",
      },
    ],
    "typescript/no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
      },
    ],
    "max-depth": ["error", 3],
    "max-nested-callbacks": ["error", 4],
    "no-nested-ternary": "error",
    "import/no-unassigned-import": [
      "error",
      {
        allow: ["**/*.css"],
      },
    ],
  },
  {{stack:#if effectOxlint}}overrides: [
    {
      files: ["apps/*/src/index.ts"],
      rules: { "effecttsgo/strict-effect-provide": "off" },
    },
    {
      files: ["**/*.test.ts", "**/*.test.tsx"],
      rules: {
        "effecttsgo/async-function": "off",
        "effecttsgo/node-builtin-import": "off",
        "effecttsgo/global-json": "off",
        "effecttsgo/global-json-in-effect": "off",
        "effecttsgo/strict-effect-provide": "off",
      },
    },
    {
      files: [
        "apps/*/src/fixtures/discord-ping.ts",
        "apps/*/src/fixtures/github-issue.ts",
        "packages/*/scripts/clean.mjs",
        "scripts/hash-env.mjs",
      ],
      rules: {
        "effecttsgo/node-builtin-import": "off",
      },
    },
    {
      // Nx hashes its inputs with Node built-ins, including in workspaces without Effect.
      files: ["scripts/hash-env.mjs"],
      rules: {
        "effecttsgo/async-function": "off",
        "effecttsgo/prefer-effect-array": "off",
        "effecttsgo/prefer-effect-string": "off",
      },
    },
  ],
  {{stack:/if}}plugins: [
    "typescript",
    "import",
    "oxc",
    "eslint",
    "unicorn",
    "node",
    {{stack:#if effectOxlint}}"effecttsgo",
    {{stack:/if}}],
  categories: {
    correctness: "error",
    suspicious: "error",
    perf: "error",
  },
});

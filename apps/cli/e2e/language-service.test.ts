import { fileURLToPath } from "node:url";
import { assert, describe, layer } from "@effect/vitest";
import { Effect } from "effect";
import { CLI } from "./harness";

const fixtureContents = `import { Effect, Schema } from "effect";
import * as Cipher from "effect/crypto/Cipher";
import * as SecureRandom from "effect/crypto/SecureRandom";

export const now = Effect.gen(function* () {
  Schema.decodeSync(Schema.String)("value");
  return new Date();
});

export const random = Math.random();
export const numberSchema = Schema.Number;
export const randomBytes = SecureRandom.randomBytesUnsafe;
export const cipherAlgorithm = Cipher.aes256Ctr;
export const mapped = [1].map((value) => value + 1);
export class Unbranded extends Schema.Class<Unbranded>("Unbranded")({ value: Schema.String }) {}
`;

const testBoundaryContents = `import path from "node:path";

export const parsed = JSON.parse("{}");
export const joined = path.join("a", "b");
`;

const unusedSuppressionContents = `// oxlint-disable-next-line no-var -- Probe for unused lint suppressions.
export const example = 1;
`;

const unusedSuppressionError =
  /unused-suppression\.ts.*Unused oxlint-disable directive.*\[Error\]/;

const quotedFile = (relativePath: string) =>
  "'" +
  fileURLToPath(new URL(relativePath, import.meta.url)).replaceAll(
    "'",
    "'\\''",
  ) +
  "'";

const generatedCatalogLint = [
  quotedFile("../../../node_modules/.bin/oxlint"),
  "--config",
  quotedFile("../../../tools/oxlint/generated-catalog.json"),
  "--disable-nested-config",
  "--ignore-pattern",
  "'**/*.test.*'",
  "--ignore-pattern",
  "'**/*.spec.*'",
  "--format=unix",
] as const;

const taggedLintProbe = `import { Data, Match } from "effect";

export type Command =
  | { readonly _tag: "create"; title: string }
  | ({ readonly "_tag": "delete" } & { id: string });

export const command: Command = { _tag: "create", title: "First" };
export const isCreate = command._tag === "create";
export const pattern = Match.when({ _tag: "create" }, () => "created");
export type Variant = Extract<Command, { _tag: "create" }> | Extract<Command, { _tag: "delete" }>;

export type Built = Data.TaggedEnum<{ create: { title: string }; delete: { id: string } }>;
`;

const boundaryLintProbe = `import { makeSessionAi } from "./ChatSessions";

export type Unparsed = unknown;
export const inspect = (input: unknown): unknown => typeof input;
export const dictionary: Record<string, unknown> = {};
export const widen = () => {
  const port: unknown = 3000;
  return port as number;
};
export const options = (debug: boolean) => ({ ...(debug ? { debug } : {}) });
`;

const boundaryLintDiagnostics = [
  "anti-slop-effect(no-service-constructor-imports)",
  "anti-slop(no-conditional-empty-object-spread)",
  "anti-slop(no-known-value-widening)",
  "anti-slop(no-runtime-typeof)",
  "anti-slop(no-unknown-parameters)",
  "anti-slop(no-unknown-returns)",
  "anti-slop(no-unknown-type-aliases)",
  "anti-slop(no-unsafe-dictionary-type)",
  "anti-slop(require-safety-comment-for-type-assertion)",
] as const;

const smokeConfigContents = `{
  "extends": "./tsconfig.json",
  "files": ["src/effect-lsp-smoke.ts"]
}
`;

const createCommand = (
  projectName: string,
  typescript: "6" | "7",
  options: {
    readonly format?: "dprint";
    readonly lint?: "biome" | "oxlint";
    readonly monorepo?: "turbo" | "vite-plus";
  } = {},
) =>
  [
    "create",
    projectName,
    "--target",
    "cli/:cli-command-hello",
    "--typescript",
    typescript,
    ...(options.format === undefined ? [] : ["--format", options.format]),
    ...(options.lint === undefined ? [] : ["--lint", options.lint]),
    ...(options.monorepo === undefined ? [] : ["--monorepo", options.monorepo]),
    "--yes",
    "--no-git",
  ] as const;

describe("generated language services", () => {
  layer(CLI.layer)("full catalog", (it) => {
    it.effect(
      "should generate the full catalog with strict Effect checks and visible advisories",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const catalogRoot = `${cli.workdir}/catalog-built`;

          yield* cli.run(
            "catalog",
            "workspace",
            "reset",
            "--root",
            catalogRoot,
          );
          yield* cli.expectExitCode(0);

          yield* cli.run(
            "catalog",
            "workspace",
            "validate",
            "--root",
            catalogRoot,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject("catalog-built", function* (project) {
            yield* project.writeFile(
              "apps/api/src/strict-lint-probe.ts",
              `import { Schema } from "effect";

export class Unbranded extends Schema.Class<Unbranded>("Unbranded")({ value: Schema.String }) {}

export const classify = (value: string) =>
  value === undefined ? "missing" : value;
`,
            );
            yield* project.writeFile(
              "apps/api/src/unused-suppression.ts",
              unusedSuppressionContents,
            );

            const lint = yield* project.exec(
              "bun",
              "run",
              "lint",
              "--format=unix",
            );

            const output = lint.stdout + lint.stderr;
            assert.notStrictEqual(lint.exitCode, 0, output);
            assert.match(
              output,
              /strict-lint-probe\.ts.*effecttsgo\(schema-class-missing-brand\)/,
            );
            assert.match(
              output,
              /strict-lint-probe\.ts.*typescript\(no-unnecessary-condition\)/,
            );
            assert.match(output, unusedSuppressionError);

            yield* project.writeFile("tagged-lint-probe.ts", taggedLintProbe);

            const probe = yield* project.exec(
              ...generatedCatalogLint,
              "tagged-lint-probe.ts",
            );

            const probeOutput = probe.stdout + probe.stderr;

            assert.strictEqual(probe.exitCode, 1, probeOutput);
            assert.strictEqual(
              probeOutput.match(
                /anti-slop-effect\(no-manual-tagged-construction\)/g,
              )?.length,
              1,
              probeOutput,
            );
            assert.strictEqual(
              probeOutput.match(/anti-slop-effect\(no-manual-tagged-union\)/g)
                ?.length,
              1,
              probeOutput,
            );

            assert.match(
              probeOutput,
              /anti-slop-effect\(no-manual-tag-comparison\)/,
            );
            assert.match(
              probeOutput,
              /\[Error\/anti-slop\(require-readable-spacing\)\]/,
            );

            yield* project.writeFile(
              "boundary-lint-probe.ts",
              boundaryLintProbe,
            );

            const boundaryProbe = yield* project.exec(
              ...generatedCatalogLint,
              "boundary-lint-probe.ts",
            );

            const boundaryOutput = boundaryProbe.stdout + boundaryProbe.stderr;

            assert.strictEqual(boundaryProbe.exitCode, 1, boundaryOutput);

            for (const diagnostic of boundaryLintDiagnostics) {
              assert.include(boundaryOutput, diagnostic);
            }

            const catalogLint = yield* project.exec(
              ...generatedCatalogLint,
              "apps",
              "packages",
            );

            assert.strictEqual(
              catalogLint.exitCode,
              0,
              catalogLint.stdout + catalogLint.stderr,
            );
          });
        }),
      { timeout: 120_000 },
    );
  });

  layer(CLI.layer)("layer", (it) => {
    it.effect(
      "should report Effect diagnostics through patched tsc when TypeScript 6 is selected",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const projectName = "typescript-6-lsp";

          yield* cli.run(
            ...createCommand(projectName, "6"),
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.expectFileNotContaining(
              "package.json",
              '"@effect/tsgo"',
            );
            yield* project.expectFileNotContaining(
              "package.json",
              '"oxlint-tsgolint"',
            );
            yield* project.expectFileNotContaining(
              "package.json",
              "effect-tsgo patch --oxlint",
            );
            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-smoke.ts",
              fixtureContents,
            );
            yield* project.writeFile(
              "apps/cli-app/tsconfig.effect-lsp-smoke.json",
              smokeConfigContents,
            );
            yield* project.expectFileNotContaining(
              ".vscode/settings.json",
              "js/ts.experimental.useTsgo",
            );
            yield* project.expectFileNotContaining(
              "packages/config-typescript/base.json",
              '"schemaNumber"',
            );
            yield* project.expectFileNotContaining(
              "packages/config-typescript/base.json",
              '"schemaSyncInEffect"',
            );

            const diagnostics = yield* project.exec(
              "./node_modules/.bin/tsc",
              "--noEmit",
              "--project",
              "apps/cli-app/tsconfig.effect-lsp-smoke.json",
            );

            assert.notStrictEqual(
              diagnostics.exitCode,
              0,
              `${diagnostics.stdout}\n${diagnostics.stderr}`,
            );
            assert.match(
              `${diagnostics.stdout}\n${diagnostics.stderr}`,
              /globalDateInEffect/,
            );
            assert.match(
              `${diagnostics.stdout}\n${diagnostics.stderr}`,
              /globalRandom/,
            );
          });
        }),
      { timeout: 60_000 },
    );

    it.effect(
      "should enable TSGo in VS Code when TypeScript 7 is selected",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const projectName = "typescript-7-editor-settings";

          yield* cli.run(
            ...createCommand(projectName, "7", { lint: "biome" }),
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.expectFileContaining(
              ".vscode/settings.json",
              '"js/ts.experimental.useTsgo": true',
            );
            yield* project.expectFileContaining(
              ".vscode/settings.json",
              '"js/ts.tsdk.path": "./node_modules/typescript/bin"',
            );
          });
        }),
      { timeout: 60_000 },
    );

    it.effect(
      "should report Effect diagnostics through TSGo when TypeScript 7 is selected",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const projectName = "typescript-7-lsp";

          yield* cli.run(
            ...createCommand(projectName, "7", { lint: "biome" }),
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-smoke.ts",
              fixtureContents,
            );
            yield* project.writeFile(
              "apps/cli-app/tsconfig.effect-lsp-smoke.json",
              smokeConfigContents,
            );

            const diagnostics = yield* project.exec(
              "./node_modules/.bin/effect-tsgo",
              "diagnostics",
              "--project",
              "apps/cli-app/tsconfig.effect-lsp-smoke.json",
              "--format",
              "json",
            );

            assert.strictEqual(
              diagnostics.exitCode,
              1,
              diagnostics.stdout + diagnostics.stderr,
            );
            assert.include(
              diagnostics.stdout,
              "effect/crypto/Cipher#aes256Ctr",
            );
            assert.notInclude(
              diagnostics.stdout,
              "effect/crypto/SecureRandom#randomBytesUnsafe",
            );

            const output = JSON.parse(diagnostics.stdout);
            assert.isTrue(
              output.diagnostics.some(
                (diagnostic: { readonly name: string }) =>
                  diagnostic.name === "globalDateInEffect",
              ),
              diagnostics.stdout,
            );
            assert.isTrue(
              output.diagnostics.some(
                (diagnostic: { readonly name: string }) =>
                  diagnostic.name === "globalRandom",
              ),
              diagnostics.stdout,
            );
            assert.isTrue(
              output.diagnostics.some(
                (diagnostic: { readonly name: string }) =>
                  diagnostic.name === "schemaNumber",
              ),
              diagnostics.stdout,
            );
            assert.isTrue(
              output.diagnostics.some(
                (diagnostic: { readonly name: string }) =>
                  diagnostic.name === "schemaSyncInEffect",
              ),
              diagnostics.stdout,
            );
          });
        }),
      { timeout: 60_000 },
    );
    it.effect(
      "should fail standalone Oxlint on strict Effect errors while reporting native style warnings",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const projectName = "typescript-7-turbo-effect-oxlint";

          yield* cli.run(
            ...createCommand(projectName, "7", {
              format: "dprint",
              lint: "oxlint",
              monorepo: "turbo",
            }),
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.expectFileContaining(
              "package.json",
              '"prepare": "effect-tsgo patch --oxlint"',
            );
            yield* project.expectFileContaining(
              "package.json",
              '"oxlint-tsgolint": "7.0.2006"',
            );
            const probe = "apps/cli-app/src/check-probe.ts";
            yield* project.writeFile(
              probe,
              "export const count: number = 'two';",
            );
            const typeCheck = yield* project.exec("bun", "run", "check");
            assert.notStrictEqual(typeCheck.exitCode, 0);
            assert.include(typeCheck.stdout + typeCheck.stderr, "TS2322");

            yield* project.writeFile(
              probe,
              "export const values = [1].map((value) => value + 1);",
            );
            const warning = yield* project.exec("bun", "run", "check");
            assert.notStrictEqual(warning.exitCode, 0);
            assert.include(
              warning.stdout + warning.stderr,
              "prefer-effect-array",
            );

            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-smoke.ts",
              fixtureContents,
            );
            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-boundary.test.ts",
              testBoundaryContents,
            );
            yield* project.writeFile(
              "apps/cli-app/src/unused-suppression.ts",
              unusedSuppressionContents,
            );

            const lint = yield* project.exec(
              "bun",
              "run",
              "lint",
              "--format=unix",
            );

            const output = `${lint.stdout}\n${lint.stderr}`;
            assert.notStrictEqual(lint.exitCode, 0, output);
            assert.match(
              output,
              /Error\/effecttsgo\(schema-class-missing-brand\)/,
            );
            assert.match(output, /Error\/effecttsgo\(unstable-api-usage\)/);
            assert.match(output, /Warning\/effecttsgo\(prefer-effect-array\)/);
            assert.match(output, unusedSuppressionError);
            assert.strictEqual(
              output.match(/effecttsgo\(global-date-in-effect\)/g)?.length,
              1,
              output,
            );
            assert.notMatch(
              output,
              /effecttsgo\((node-builtin-import|prefer-schema-over-json)\)/,
            );
          });
        }),
      { timeout: 60_000 },
    );

    it.effect(
      "should enable TSGo in VS Code when TypeScript 7 uses dprint and oxlint",
      () =>
        Effect.gen(function* () {
          const cli = yield* CLI;
          const projectName = "typescript-7-dprint-oxlint";

          yield* cli.run(
            ...createCommand(projectName, "7", {
              format: "dprint",
              lint: "oxlint",
            }),
            "--root",
            cli.workdir,
          );
          yield* cli.expectExitCode(0);

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.expectFileContaining(
              ".vscode/settings.json",
              '"editor.defaultFormatter": "dprint.dprint"',
            );
            yield* project.expectFileContaining(
              ".vscode/settings.json",
              '"js/ts.experimental.useTsgo": true',
            );
            yield* project.expectFileContaining(
              "package.json",
              '"prepare": "effect-tsgo patch --oxlint"',
            );
            yield* project.expectFileContaining(
              "package.json",
              '"oxlint-tsgolint": "7.0.2006"',
            );
            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-smoke.ts",
              fixtureContents,
            );
            yield* project.writeFile(
              "apps/cli-app/src/effect-lsp-boundary.test.ts",
              testBoundaryContents,
            );

            const lint = yield* project.exec(
              "bun",
              "run",
              "lint",
              "--format=unix",
            );

            const output = `${lint.stdout}\n${lint.stderr}`;
            assert.notStrictEqual(lint.exitCode, 0, output);
            assert.match(
              output,
              /Error\/effecttsgo\(schema-class-missing-brand\)/,
            );
            assert.match(output, /Error\/effecttsgo\(unstable-api-usage\)/);
            assert.match(output, /Warning\/effecttsgo\(prefer-effect-array\)/);
            assert.strictEqual(
              output.match(/effecttsgo\(global-date-in-effect\)/g)?.length,
              1,
              output,
            );
            assert.notMatch(
              output,
              /effecttsgo\((node-builtin-import|prefer-schema-over-json)\)/,
            );
          });
        }),
      { timeout: 60_000 },
    );
  });
});

import { assert, describe, layer } from "@effect/vitest";
import { Array as Arr, Effect, Record, Result, Schema } from "effect";
import antiSlopProfile from "../../../tools/oxlint/anti-slop.json";
import {
  expectGeneratedCatalogLintPasses,
  lintGeneratedCatalog,
} from "./fixtures/generated-catalog-lint";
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

const antiSlopProbe = `import { Queue, Layer, Redacted, Context, Data, Effect, Match, Schedule, Schema } from "effect";
import { HttpClient } from "effect/http";
import { SqlClient } from "effect/sql";
import { vi } from "vitest";
import { makeSessionAi } from "./ChatSessions";

export type Command =
  | { readonly _tag: "create"; title: string }
  | ({ readonly "_tag": "delete" } & { id: string });

export const command: Command = { _tag: "create", title: "First" };
export const isCreate = command._tag === "create";
export const pattern = Match.when({ _tag: "create" }, () => "created");
export type Variant = Extract<Command, { _tag: "create" }> | Extract<Command, { _tag: "delete" }>;

export type Built = Data.TaggedEnum<{ create: { title: string }; delete: { id: string } }>;

export type Unparsed = unknown;
export const inspect = (input: unknown): unknown => typeof input;
export const dictionary: Record<string, unknown> = {};
export const widen = () => {
  const port: unknown = 3000;
  return port as number;
};
export const options = (debug: boolean) => ({ ...(debug ? { debug } : {}) });

export const mapAfterFilter = [0, 1].filter(Boolean).map(String);
export const input = "sample" as unknown as number;
export const broadObject = (value: object) => value;
export const copyOnEachStep = [1].reduce((acc, next) => acc.concat(next), []);
export const indirectCall = Reflect.apply(String, null, [1]);
export const indirectGet = Reflect.get({ value: 1 }, "value");
export const exampleShape = 1;
vi.mock("./dependency");

const Greeting = Schema.Struct({ greeting: Schema.String });
export const greet = (input: typeof Greeting.Type) => input.greeting;
export const nameColor = (value: number) => value === 1 ? "red" : value === 2 ? "blue" : "green";
export const catchTag = Effect.catch((error) => error._tag === "Missing" ? Effect.void : Effect.fail(error));
export const retryForever = Effect.retry(Effect.fail("offline"), Schedule.forever);
export const requestInWrite = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql.withTransaction(HttpClient.get(url));
});
export class Store extends Context.Service<Store>()("Example") {
  static find = (id) => Store.use(store => store.find(id));
}
export const capture = Effect.gen(function* () {
  const services = yield* Effect.context<Store>();
  return () => work.pipe(Effect.provideContext(services));
});
export const logged = Effect.log(Redacted.value(password));
export const failed = Effect.fail({ key: Redacted.value(token) });
export const connection = Layer.effect(Store, Effect.orDie(connect));
export const backlog = Queue.unbounded();
export const detached = Effect.forkDetach(Effect.void);
export const unnamed = Effect.fn(function* () {
  throw new Error("probe");
});

// oxlint-disable-next-line anti-slop/no-runtime-typeof -- Deliberately unused.
export const staleSuppression = 1;

// oxlint-disable-next-line effecttsgo/global-json -- Belongs to the generated project's own lint pass.
export const foreignSuppression = JSON.parse("{}");
`;

const PluginRules = Schema.Struct({
  default: Schema.Struct({
    rules: Schema.Record(Schema.String, Schema.Unknown),
  }),
});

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
            yield* expectGeneratedCatalogLintPasses(project);

            yield* project.writeFile(
              "apps/server-api/src/strict-lint-probe.ts",
              `import { Schema } from "effect";

export class Unbranded extends Schema.Class<Unbranded>("Unbranded")({ value: Schema.String }) {}

export const classify = (value: string) =>
  value === undefined ? "missing" : value;
`,
            );
            yield* project.writeFile(
              "apps/server-api/src/unused-suppression.ts",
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

            yield* project.writeFile("src/anti-slop-probe.ts", antiSlopProbe);

            const diagnostics = yield* lintGeneratedCatalog(project);

            const errorRules = Arr.filterMap(
              diagnostics,
              ({ code, severity }) =>
                code && severity === "error"
                  ? Result.succeed(code)
                  : Result.fail(undefined),
            );

            const configuredRules = Record.keys(antiSlopProfile.rules);

            const registeredRules = yield* Effect.forEach(
              antiSlopProfile.jsPlugins,
              ({ name, specifier }) =>
                Effect.gen(function* () {
                  const source = new URL(
                    `../../../tools/oxlint/${specifier}`,
                    import.meta.url,
                  );

                  const module = yield* Effect.promise<unknown>(
                    () => import(source.href),
                  );

                  const { default: plugin } = yield* Schema.decodeUnknownEffect(
                    PluginRules,
                  )(module).pipe(Effect.orDie);

                  return Arr.map(
                    Record.keys(plugin.rules),
                    (rule) => `${name}/${rule}`,
                  );
                }),
            );

            assert.sameMembers(configuredRules, Arr.flatten(registeredRules));

            const expectedErrors = Arr.map(
              configuredRules,
              (rule) => `${rule.replace("/", "(")})`,
            );

            assert.sameMembers(Arr.dedupe(errorRules), expectedErrors);
            assert.lengthOf(
              Arr.filter(
                errorRules,
                (code) =>
                  code === "anti-slop-effect(no-manual-tagged-construction)" ||
                  code === "anti-slop-effect(no-manual-tagged-union)",
              ),
              2,
            );

            const unused = Arr.filter(diagnostics, ({ message }) =>
              message.startsWith("Unused oxlint-disable directive"),
            );

            assert.lengthOf(unused, 1);
            assert.equal(unused[0]?.severity, "error");
            assert.match(
              unused[0]?.filename ?? "",
              /src\/anti-slop-probe\.ts$/,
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
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint",
            "vp lint",
          );
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint:fix",
            "vp lint --fix",
          );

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
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint",
            "oxlint",
          );
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint:fix",
            "oxlint --fix",
          );

          yield* cli.withinProject(projectName, function* (project) {
            yield* project.expectFileContaining(
              "package.json",
              '"prepare": "effect-tsgo patch --oxlint"',
            );
            yield* project.expectFileContaining(
              "package.json",
              '"oxlint-tsgolint": "7.1.2000"',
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
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint",
            "effect-tsgo vp lint",
          );
          yield* cli.expectJsonFile(
            `${projectName}/package.json`,
            "scripts.lint:fix",
            "effect-tsgo vp lint --fix",
          );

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
              '"oxlint-tsgolint": "7.1.2000"',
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

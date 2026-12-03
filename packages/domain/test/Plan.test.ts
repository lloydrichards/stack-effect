import { assert, describe, it } from "@effect/vitest";
import {
  ModuleId,
  TargetIdentity,
  TargetKey,
  TargetKind,
} from "@repo/domain/Catalog";
import {
  ContributionTokenContext,
  Plan,
  RepositoryPath,
  sortedContributors,
} from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { Schema } from "effect";

it("decodes canonical repository paths and rejects aliases and traversal", () => {
  for (const path of [
    ".",
    "apps/backend/api",
    "apps/vendor:api",
    "packages/User App/package.json",
  ])
    assert.strictEqual(Schema.decodeUnknownSync(RepositoryPath)(path), path);

  for (const path of [
    "",
    "/apps/api",
    "../api",
    "apps/../api",
    "apps//api",
    "apps/./api",
    "apps/api/",
    "C:\\api",
    "C:api",
  ])
    assert.isFalse(Schema.is(RepositoryPath)(path), path);
});

describe("@repo/domain Plan", () => {
  const baseline = {
    root: "/workspace",
    paths: [
      { _tag: "missing", path: RepositoryPath.make("README.md") },
      { _tag: "missing", path: RepositoryPath.make("package.json") },
    ],
  } as const;

  it("should accept the four classifications and reject any other value when decoding an outcome", () => {
    const decodeOutcome = Schema.decodeUnknownSync(Plan.fields.outcomes.value);

    const outcome = (classification: string) => ({
      _tag: "complete",
      path: "package.json",
      classification,
      contents: "{}",
    });

    for (const classification of [
      "create",
      "modify",
      "unchanged",
      "conflict",
    ]) {
      assert.strictEqual(
        decodeOutcome(outcome(classification)).classification,
        classification,
      );
    }

    assert.throws(() => decodeOutcome(outcome("delete")));
  });

  it("should order outcomes, baseline paths, and same-path diagnostics canonically when a Plan is sorted", () => {
    const plan = new Plan({
      baseline: {
        root: "/workspace",
        paths: [
          { _tag: "missing", path: RepositoryPath.make("z.txt") },
          { _tag: "file", path: RepositoryPath.make("a.txt"), sha256: "abc" },
          ...[
            "packages/domain/src/Api.ts",
            "apps/web/src/App.tsx",
            "packages/domain/tsconfig.json",
            "packages/domain/src/index.ts",
          ].map((path) => ({
            _tag: "file" as const,
            path: RepositoryPath.make(path),
            sha256: "abc",
          })),
        ],
      },
      outcomes: [
        {
          _tag: "complete",
          path: RepositoryPath.make("packages/domain/src/Api.ts"),
          classification: "create",
          contents: 'export const Api = "Api";\n',
        },
        {
          _tag: "complete",
          path: RepositoryPath.make("apps/web/src/App.tsx"),
          classification: "conflict",
          contents: "export const App = () => null;\n",
        },
        {
          _tag: "complete",
          path: RepositoryPath.make("packages/domain/tsconfig.json"),
          classification: "conflict",
          contents: "{}\n",
        },
        {
          _tag: "complete",
          path: RepositoryPath.make("packages/domain/src/index.ts"),
          classification: "conflict",
          contents: "export {};\n",
        },
      ],
      conflicts: [
        {
          _tag: "jsxSlotTargetNotFound",
          contributors: [],
          path: RepositoryPath.make("apps/web/src/App.tsx"),
          slotId: "footer",
        },
        {
          _tag: "jsxSlotTargetNotFound",
          contributors: [],
          path: RepositoryPath.make("apps/web/src/App.tsx"),
          slotId: "components",
        },
        {
          _tag: "tsconfig",
          contributors: [],
          path: RepositoryPath.make("packages/domain/tsconfig.json"),
        },
        {
          _tag: "completeFile",
          contributors: [],
          path: RepositoryPath.make("packages/domain/src/index.ts"),
        },
      ],
    }).toSorted();

    assert.deepStrictEqual(
      plan.outcomes.map((outcome) => outcome.path),
      [
        "apps/web/src/App.tsx",
        "packages/domain/src/Api.ts",
        "packages/domain/src/index.ts",
        "packages/domain/tsconfig.json",
      ],
    );
    assert.deepStrictEqual(
      plan.baseline.paths.map((entry) => entry.path),
      [
        "a.txt",
        "apps/web/src/App.tsx",
        "packages/domain/src/Api.ts",
        "packages/domain/src/index.ts",
        "packages/domain/tsconfig.json",
        "z.txt",
      ],
    );
    assert.deepStrictEqual(
      plan.conflicts.map((conflict) => conflict.path),
      [
        "packages/domain/src/index.ts",
        "apps/web/src/App.tsx",
        "apps/web/src/App.tsx",
        "packages/domain/tsconfig.json",
      ],
    );
    assert.deepStrictEqual(plan.conflicts.slice(1, 3), [
      {
        _tag: "jsxSlotTargetNotFound",
        contributors: [],
        path: RepositoryPath.make("apps/web/src/App.tsx"),
        slotId: "components",
      },
      {
        _tag: "jsxSlotTargetNotFound",
        contributors: [],
        path: RepositoryPath.make("apps/web/src/App.tsx"),
        slotId: "footer",
      },
    ]);
  });

  const decodePlan = Schema.decodeUnknownSync(Plan);

  const invalidPlans: ReadonlyArray<{
    readonly name: string;
    readonly message: string;
    readonly decode: () => Plan;
  }> = [
    {
      name: "duplicate baseline paths",
      message: "duplicate path: README.md",
      decode: () =>
        decodePlan({
          baseline: {
            root: "/workspace",
            paths: [
              { _tag: "missing", path: RepositoryPath.make("README.md") },
              { _tag: "directory", path: RepositoryPath.make("README.md") },
            ],
          },
          outcomes: [],
          conflicts: [],
        }),
    },
    {
      name: "duplicate outcome paths",
      message: "Plan outcome paths must be unique",
      decode: () =>
        decodePlan({
          baseline,
          outcomes: [
            {
              _tag: "complete",
              path: RepositoryPath.make("README.md"),
              classification: "create",
              contents: "# Repo\n",
            },
            {
              _tag: "complete",
              path: RepositoryPath.make("README.md"),
              classification: "modify",
              contents: "# Updated\n",
            },
          ],
          conflicts: [],
        }),
    },
    {
      name: "duplicate exact conflict diagnostics",
      message: "duplicate scripts conflict at package.json",
      decode: () =>
        decodePlan({
          baseline,
          outcomes: [
            {
              _tag: "complete",
              path: RepositoryPath.make("package.json"),
              classification: "conflict",
              contents: "{}\n",
            },
          ],
          conflicts: [
            {
              _tag: "scripts",
              contributors: [],
              path: RepositoryPath.make("package.json"),
              name: "test",
            },
            {
              _tag: "scripts",
              contributors: [],
              path: RepositoryPath.make("package.json"),
              name: "test",
            },
          ],
        }),
    },
    {
      name: "orphan conflict diagnostics",
      message: "must reference a conflicted outcome: README.md",
      decode: () =>
        decodePlan({
          baseline,
          outcomes: [],
          conflicts: [
            {
              _tag: "completeFile",
              contributors: [],
              path: RepositoryPath.make("README.md"),
            },
          ],
        }),
    },
    {
      name: "conflicted outcomes without diagnostics",
      message: "must have at least one conflict diagnostic: README.md",
      decode: () =>
        decodePlan({
          baseline,
          outcomes: [
            {
              _tag: "complete",
              path: RepositoryPath.make("README.md"),
              classification: "conflict",
              contents: "# Repo\n",
            },
          ],
          conflicts: [],
        }),
    },
    {
      name: "outcomes outside the baseline",
      message: "Plan baseline does not cover docs/guide.md",
      decode: () =>
        decodePlan({
          baseline,
          outcomes: [
            {
              _tag: "complete",
              path: RepositoryPath.make("docs/guide.md"),
              classification: "create",
              contents: "# Guide\n",
            },
          ],
          conflicts: [],
        }),
    },
  ];

  it.each(invalidPlans)(
    "should name the broken invariant when a Plan has $name",
    ({ decode, message }) => {
      assert.throws(decode, message);
    },
  );

  it("should keep a directory's paths together when another name extends it with a hyphen", () => {
    const sibling = RepositoryPath.make("packages/sdk-other/package.json");
    const nested = RepositoryPath.make("packages/sdk/package.json");

    const plan = new Plan({
      baseline: {
        root: "/workspace",
        paths: [sibling, nested].map((path) => ({ _tag: "missing", path })),
        packageOwners: [
          { path: sibling, name: "@repo/sdk-other" },
          { path: nested, name: "@repo/sdk" },
        ],
      },
      outcomes: [],
      conflicts: [],
    }).toSorted();

    assert.deepStrictEqual(
      plan.baseline.paths.map((entry) => entry.path),
      [nested, sibling],
    );
    assert.deepStrictEqual(
      plan.baseline.packageOwners?.map((owner) => owner.path),
      [nested, sibling],
    );
  });

  it("should sort conflicts on one path identically when they arrive in another order", () => {
    const manifest = RepositoryPath.make("package.json");
    const index = RepositoryPath.make("src/index.ts");

    const conflicts = [
      { _tag: "exports", contributors: [], path: manifest, name: "./b" },
      { _tag: "exports", contributors: [], path: manifest, name: "./a" },
      {
        _tag: "dependencies",
        contributors: [],
        path: manifest,
        section: "dependencies",
        name: "effect",
      },
      {
        _tag: "dependencies",
        contributors: [],
        path: manifest,
        section: "devDependencies",
        name: "effect",
      },
      {
        _tag: "dependencies",
        contributors: [],
        path: manifest,
        section: "dependencies",
        name: "alpha",
      },
      { _tag: "scripts", contributors: [], path: manifest, name: "test" },
      { _tag: "scripts", contributors: [], path: manifest, name: "build" },
      {
        _tag: "compositionTargetNotFound",
        contributors: [],
        path: index,
        targetVariable: "layer",
        functionName: "pipe",
      },
      {
        _tag: "compositionTargetNotFound",
        contributors: [],
        path: index,
        targetVariable: "app",
        functionName: "pipe",
      },
    ] as const;

    const sortedFrom = (
      order: typeof conflicts | ReadonlyArray<(typeof conflicts)[number]>,
    ) =>
      new Plan({
        baseline: {
          root: "/workspace",
          paths: [manifest, index].map((path) => ({
            _tag: "file",
            path,
            sha256: "abc",
          })),
        },
        outcomes: [manifest, index].map((path) => ({
          _tag: "complete",
          path,
          classification: "conflict",
          contents: "",
        })),
        conflicts: order,
      }).toSorted().conflicts;

    assert.deepStrictEqual(
      sortedFrom([...conflicts].reverse()),
      sortedFrom(conflicts),
    );
  });
});

describe("ContributionTokenContext.resolve", () => {
  const nested = new TargetIdentity({
    kind: TargetKind.make("package"),
    name: "sdk/client",
  });

  it("should keep replacement characters literal when the recipe or a workspace description contains $&", () => {
    const recipe =
      "bunx stack-effect@latest create sdk --catalog 'mine=https://example.com/catalog.json?q=$&'";

    const context = new ContributionTokenContext({
      targetPath: nested.toPath(),
      identity: nested,
      config: new StackConfig({ name: "sdk", runtime: { _tag: "bun" } }),
      scaffoldRecipe: recipe,
      projectTargets: [
        {
          identity: nested,
          targetPath: nested.toPath(),
          description: "Price $& guide",
        },
      ],
    });

    assert.strictEqual(context.resolve("{{stack:scaffoldRecipe}}"), recipe);
    assert.include(
      context.resolve("{{stack:workspaceTargets}}"),
      "Price $& guide",
    );
  });

  it("keeps the separator after a named dependency package token", () => {
    const context = new ContributionTokenContext({
      targetPath: RepositoryPath.make("."),
      identity: new TargetIdentity({
        kind: TargetKind.make("workspace"),
        name: "sdk",
      }),
      config: new StackConfig({ name: "sdk", runtime: { _tag: "bun" } }),
      dependencyPackages: {
        "demo-preset/api": "cloudflare-worker-api",
      },
    });

    assert.strictEqual(
      context.resolve(
        "{{stack:targetPath}}{{stack:dependencyPackage=demo-preset/api}}/alchemy",
      ),
      "cloudflare-worker-api/alchemy",
    );
  });

  it("should resolve path tokens and a flat npm name when the target name is nested", () => {
    const context = new ContributionTokenContext({
      targetPath: nested.toPath(),
      identity: nested,
      config: new StackConfig({ name: "sdk", runtime: { _tag: "bun" } }),
    });

    assert.strictEqual(
      context.resolve(
        "{{stack:targetPath}}/src {{stack:targetDir}} {{stack:packageName}}",
      ),
      "packages/sdk/client/src packages/sdk/client @repo/sdk-client",
    );
    assert.strictEqual(
      context.resolve("{{stack:projectRoot}}/README.md"),
      "../../../README.md",
    );
  });

  const makeContext = (
    configOverrides: Partial<StackConfig> = {},
    moduleIds?: ReadonlyArray<string>,
  ) =>
    new ContributionTokenContext({
      targetPath: RepositoryPath.make("apps/server-api"),
      identity: new TargetIdentity({
        kind: TargetKind.make("server"),
        name: "api",
      }),
      config: new StackConfig({
        name: "my-project",
        runtime: { _tag: "bun" },
        ...configOverrides,
      }),
      moduleIds,
    });

  const node = (packageManager: "pnpm" | "npm") =>
    ({ runtime: { _tag: "node", packageManager } }) as const;

  it.each([
    {
      label: "the target is named",
      name: "api",
      expected: "server api my-project",
    },
    {
      label: "the target is unnamed",
      name: "",
      expected: "server server my-project",
    },
  ])(
    "should resolve the target kind, target name, and project name when $label",
    ({ name, expected }) => {
      const identity = new TargetIdentity({
        kind: TargetKind.make("server"),
        name,
      });

      const context = new ContributionTokenContext({
        targetPath: identity.toPath(),
        identity,
        config: new StackConfig({
          name: "my-project",
          runtime: { _tag: "bun" },
        }),
      });

      assert.strictEqual(
        context.resolve(
          "{{stack:targetKind}} {{stack:targetName}} {{stack:projectName}}",
        ),
        expected,
      );
    },
  );

  it.each([
    {
      label: "Bun",
      config: {},
      runtime: "bun",
      packageManager: "bun",
      runCommand: "bun run",
    },
    {
      label: "Deno",
      config: { runtime: { _tag: "deno" } },
      runtime: "deno",
      packageManager: "deno",
      runCommand: "deno task",
    },
    {
      label: "Node with pnpm",
      config: node("pnpm"),
      runtime: "node",
      packageManager: "pnpm",
      runCommand: "pnpm run",
    },
    {
      label: "Node with npm",
      config: node("npm"),
      runtime: "node",
      packageManager: "npm",
      runCommand: "npm run",
    },
  ] as const)(
    "should resolve the runtime, package manager, and run command when the project uses $label",
    ({ config, runtime, packageManager, runCommand }) => {
      const ctx = makeContext(config);

      assert.strictEqual(
        ctx.resolve(
          "{{stack:runtime}}|{{stack:packageManager}}|{{stack:runCommand}}",
        ),
        `${runtime}|${packageManager}|${runCommand}`,
      );
      assert.match(
        ctx.resolve("{{stack:packageManagerSpec}}"),
        new RegExp(`^${packageManager}@\\d+\\.\\d+\\.\\d+$`),
      );
    },
  );

  it("should resolve paths relative to the repository root when the target is the workspace", () => {
    const workspace = new TargetIdentity({
      kind: TargetKind.make("workspace"),
      name: "",
    });

    const context = new ContributionTokenContext({
      targetPath: workspace.toPath(),
      identity: workspace,
      config: new StackConfig({ name: "my-project", runtime: { _tag: "bun" } }),
    });

    assert.strictEqual(
      context.resolve(
        "{{stack:targetPath}}/biome.json {{stack:projectRoot}}/README.md [{{stack:targetDir}}]",
      ),
      "biome.json ./README.md []",
    );
  });

  it("should list each application in a table when project targets are provided", () => {
    const api = new TargetIdentity({
      kind: TargetKind.make("server"),
      name: "api",
    });

    const context = new ContributionTokenContext({
      targetPath: api.toPath("api"),
      identity: api,
      config: new StackConfig({ name: "my-project", runtime: { _tag: "bun" } }),
      projectTargets: [
        {
          identity: new TargetIdentity({
            kind: TargetKind.make("workspace"),
            name: "",
          }),
          targetPath: RepositoryPath.make("."),
          description: "Root",
        },
        {
          identity: api,
          targetPath: RepositoryPath.make("apps/My API"),
          description: "Serves | the API\nover HTTP",
        },
      ],
    });

    assert.deepStrictEqual(
      context.resolve("{{stack:workspaceTargets}}").split("\n"),
      [
        "| Workspace | Responsibility |",
        "| --- | --- |",
        "| [apps/My API](apps/My%20API) | Serves \\| the API over HTTP |",
      ],
    );
  });

  it.each([
    {
      label: "the context has no project targets",
      kinds: undefined,
      expected: "",
    },
    { label: "the project target list is empty", kinds: [], expected: "" },
    {
      label: "the project has only the workspace and packages",
      kinds: ["workspace", "package"],
      expected: "",
    },
    {
      label: "the project has an application",
      kinds: ["package", "server"],
      expected: "apps",
    },
  ])(
    "should resolve {{stack:#if hasApps}} to '$expected' when $label",
    ({ kinds, expected }) => {
      const api = new TargetIdentity({
        kind: TargetKind.make("server"),
        name: "api",
      });

      const context = new ContributionTokenContext({
        targetPath: api.toPath("api"),
        identity: api,
        config: new StackConfig({
          name: "my-project",
          runtime: { _tag: "bun" },
        }),
        projectTargets: kinds?.map((kind) => ({
          identity: new TargetIdentity({
            kind: TargetKind.make(kind),
            name: kind === "workspace" ? "" : "core",
          }),
          targetPath: RepositoryPath.make(
            kind === "workspace" ? "." : "apps/core",
          ),
          description: kind,
        })),
      });

      assert.strictEqual(
        context.resolve("{{stack:#if hasApps}}apps{{stack:/if}}"),
        expected,
      );
    },
  );

  it("should point to `stack-effect add` instead of a table when the workspace has no applications", () => {
    const rendered = makeContext().resolve("{{stack:workspaceTargets}}");

    assert.notInclude(rendered, "| Workspace |");
    assert.include(rendered, "stack-effect add");
  });

  it.each([
    {
      label: "lint is set",
      config: { lint: "biome" },
      token: "{{stack:lint}}",
      expected: "biome",
    },
    {
      label: "format is set",
      config: { format: "dprint" },
      token: "{{stack:format}}",
      expected: "dprint",
    },
    {
      label: "test is set",
      config: { test: "vitest" },
      token: "{{stack:test}}",
      expected: "vitest",
    },
    {
      label: "monorepo is set",
      config: { monorepo: "turbo" },
      token: "{{stack:monorepo}}",
      expected: "turbo",
    },
    {
      label: "typescript is set",
      config: { typescript: "7" },
      token: "{{stack:typescript}}",
      expected: "7",
    },
    {
      label: "lint is unset",
      config: {},
      token: "{{stack:lint}}",
      expected: "",
    },
    {
      label: "no scaffold recipe is given",
      config: {},
      token: "{{stack:scaffoldRecipe}}",
      expected: "",
    },
    {
      label: "format is unset",
      config: {},
      token: "{{stack:format}}",
      expected: "",
    },
    {
      label: "test is unset",
      config: {},
      token: "{{stack:test}}",
      expected: "",
    },
    {
      label: "monorepo is unset",
      config: {},
      token: "{{stack:monorepo}}",
      expected: "",
    },
    {
      label: "typescript is unset",
      config: {},
      token: "{{stack:typescript}}",
      expected: "6",
    },
    {
      label: "the runtime is Bun",
      config: {},
      token: "{{stack:workspaceDependency}}",
      expected: "workspace:*",
    },
    {
      label: "the package manager is pnpm",
      config: node("pnpm"),
      token: "{{stack:workspaceDependency}}",
      expected: "workspace:*",
    },
    {
      label: "the package manager is npm",
      config: node("npm"),
      token: "{{stack:workspaceDependency}}",
      expected: "*",
    },
  ] as const)(
    "should resolve $token to '$expected' when $label",
    ({ config, token, expected }) => {
      assert.strictEqual(makeContext(config).resolve(token), expected);
    },
  );

  it.each([
    {
      label: "the field is set",
      config: { lint: "biome" },
      template: "{{stack:#if lint}}yes{{stack:/if}}",
      expected: "yes",
    },
    {
      label: "the field is unset",
      config: {},
      template: "{{stack:#if lint}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "format is unset",
      config: {},
      template: "{{stack:#if format}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "test is unset",
      config: {},
      template: "{{stack:#if test}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the field is an empty string",
      config: { lint: "" },
      template: "{{stack:#if lint}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the field is unknown",
      config: { lint: "biome" },
      template: "{{stack:#if unknown}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the field equals the value",
      config: { lint: "biome" },
      template: "{{stack:#if lint=biome}}yes{{stack:/if}}",
      expected: "yes",
    },
    {
      label: "the field differs from the value",
      config: { lint: "oxlint" },
      template: "{{stack:#if lint=biome}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the compared field is unset",
      config: {},
      template: "{{stack:#if lint=biome}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the compared field is unknown",
      config: { lint: "biome" },
      template: "{{stack:#if unknown=value}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the value contains a hyphen",
      config: { monorepo: "vite-plus" },
      template: "{{stack:#if monorepo=vite-plus}}yes{{stack:/if}}",
      expected: "yes",
    },
    {
      label: "the runtime is Bun and the condition names bun",
      config: {},
      template: "{{stack:#if runtime=bun}}yes{{stack:/if}}",
      expected: "yes",
    },
    {
      label: "the runtime is Node and the condition names bun",
      config: node("pnpm"),
      template: "{{stack:#if runtime=bun}}yes{{stack:/if}}",
      expected: "",
    },
    {
      label: "the runtime is Node and the condition names node",
      config: node("pnpm"),
      template: "{{stack:#if runtime=node}}yes{{stack:/if}}",
      expected: "yes",
    },
  ] as const)(
    "should resolve $template to '$expected' when $label",
    ({ config, template, expected }) => {
      assert.strictEqual(makeContext(config).resolve(template), expected);
    },
  );

  it.each([
    {
      label: "no modules are attached",
      moduleIds: undefined,
      expected: "private",
    },
    {
      label: "the named module is attached",
      moduleIds: ["package-library"],
      expected: "public",
    },
    {
      label: "only another module is attached",
      moduleIds: ["other"],
      expected: "private",
    },
  ])(
    "should select the '$expected' branch when $label",
    ({ moduleIds, expected }) => {
      assert.strictEqual(
        makeContext({}, moduleIds).resolve(
          "{{stack:#if module=package-library}}public{{stack:/if}}{{stack:#if noModule=package-library}}private{{stack:/if}}",
        ),
        expected,
      );
    },
  );

  it.each([
    { label: "no monorepo tool is configured", config: {}, expected: "native" },
    {
      label: "a monorepo tool is configured",
      config: { monorepo: "nx" },
      expected: "external",
    },
  ])(
    "should select the $expected workspace task when $label",
    ({ config, expected }) => {
      assert.strictEqual(
        makeContext(config).resolve(
          "{{stack:#if monorepo}}external{{stack:/if}}{{stack:#if noMonorepo}}native{{stack:/if}}",
        ),
        expected,
      );
    },
  );

  it.each([
    {
      label: "TypeScript 7 uses Oxlint outside Vite+",
      config: { typescript: "7", lint: "oxlint", monorepo: "turbo" },
      expected: "effect/standalone/standalone-effect/",
    },
    {
      label: "TypeScript 7 uses Oxlint inside Vite+",
      config: { typescript: "7", lint: "oxlint", monorepo: "vite-plus" },
      expected: "effect///",
    },
    {
      label: "TypeScript 7 uses Oxlint with no monorepo tool",
      config: { typescript: "7", lint: "oxlint" },
      expected: "effect/standalone/standalone-effect/",
    },
    {
      label: "TypeScript 6 uses Oxlint",
      config: { typescript: "6", lint: "oxlint" },
      expected: "/standalone//",
    },
    {
      label: "TypeScript 7 uses another linter",
      config: { typescript: "7", lint: "biome" },
      expected: "///typescript",
    },
    {
      label: "TypeScript 6 uses another linter",
      config: { typescript: "6", lint: "biome" },
      expected: "///",
    },
  ] as const)(
    "should derive the Oxlint and diagnostics flags '$expected' when $label",
    ({ config, expected }) => {
      assert.strictEqual(
        makeContext(config).resolve(
          "{{stack:#if effectOxlint}}effect{{stack:/if}}/{{stack:#if standaloneOxlint}}standalone{{stack:/if}}/{{stack:#if standaloneEffectOxlint}}standalone-effect{{stack:/if}}/{{stack:#if typescript7Diagnostics}}typescript{{stack:/if}}",
        ),
        expected,
      );
    },
  );

  it.each([
    {
      label: "every condition holds",
      config: { lint: "biome", format: "biome" },
      expected: "lint-biome format-biome",
    },
    {
      label: "only one condition holds",
      config: { lint: "biome", format: "dprint" },
      expected: "lint-biome ",
    },
  ] as const)(
    "should resolve each conditional independently when $label",
    ({ config, expected }) => {
      assert.strictEqual(
        makeContext(config).resolve(
          "{{stack:#if lint=biome}}lint-biome{{stack:/if}} {{stack:#if format=biome}}format-biome{{stack:/if}}",
        ),
        expected,
      );
    },
  );

  it("should keep every line when a conditional body spans lines", () => {
    assert.strictEqual(
      makeContext({ lint: "biome" }).resolve(
        "{{stack:#if lint=biome}}line1\nline2\nline3{{stack:/if}}",
      ),
      "line1\nline2\nline3",
    );
  });
});

describe("sortedContributors", () => {
  it("lists each contributor once, with a target before its modules", () => {
    const web = TargetKey.make("client-react/web");
    const api = TargetKey.make("server/api");
    const http = { targetKey: api, moduleId: ModuleId.make("server-http-api") };

    assert.deepStrictEqual(
      sortedContributors([
        http,
        { targetKey: web, moduleId: ModuleId.make("client-react-http-api") },
        { targetKey: api },
        http,
      ]),
      [
        { targetKey: web, moduleId: ModuleId.make("client-react-http-api") },
        { targetKey: api },
        http,
      ],
    );
  });
});

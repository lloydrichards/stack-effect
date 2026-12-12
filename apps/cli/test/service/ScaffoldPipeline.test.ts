import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type Apply,
  ApplyError,
  ApplyResult,
  PublicationError,
} from "@repo/domain/Apply";
import { Blueprint } from "@repo/domain/Blueprint";
import { ModuleId, TargetKey } from "@repo/domain/Catalog";
import type { FinalizeScript } from "@repo/domain/Finalize";
import { Plan, RepositoryPath } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { Applier } from "@repo/scaffold/Apply";
import { Finalizer, type FinalizeExecution } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import {
  Cause,
  Effect,
  Exit,
  FileSystem,
  Layer,
  PlatformError,
  Result,
  Stream,
} from "effect";
import { TestConsole, TestTerminal } from "effect/testing";
import { RunMode } from "../../src/lib/runMode";
import { ConfigureService } from "../../src/service/ConfigureService";
import { runScaffold } from "../../src/service/ScaffoldPipeline";

const terminalLayer = TestTerminal.layer();

const blueprint = new Blueprint({ nodes: [], edges: [] });
const baseline = { root: "/tmp/pipeline-app", paths: [] };
const workspace = { targetKey: TargetKey.make(".") };

const denoDev = {
  targetKey: TargetKey.make("package/app"),
  moduleId: ModuleId.make("deno-dev"),
};

const plan = new Plan({ baseline, outcomes: [], conflicts: [] });

const conflictPlan = new Plan({
  baseline: {
    root: "/tmp/pipeline-app",
    paths: [{ _tag: "missing", path: RepositoryPath.make("package.json") }],
  },
  outcomes: [
    {
      _tag: "complete",
      path: RepositoryPath.make("package.json"),
      classification: "conflict",
      contents: "{}",
    },
  ],
  conflicts: [
    {
      _tag: "completeFile",
      contributors: [workspace],
      path: RepositoryPath.make("package.json"),
    },
    {
      _tag: "scripts",
      contributors: [denoDev],
      path: RepositoryPath.make("package.json"),
      name: "test",
    },
  ],
});

const emptyResultFields = {
  created: [],
  modified: [],
  skipped: [],
  failed: [],
};

const applyResult = new ApplyResult(emptyResultFields);

const config = new StackConfig({
  name: "pipeline-app",
  runtime: { _tag: "bun" },
});

const script = {
  label: "Failing finalize",
  command: "exit 1",
  workdir: RepositoryPath.make("."),
  phase: "finalize" as const,
  origin: "test",
};

const request = {
  blueprint,
  repositoryRoot: "/tmp/pipeline-app",
  config,
};

const assumeYes = RunMode.cases.write.make({
  confirm: "assume-yes",
  scripts: "all",
});

const ask = RunMode.cases.write.make({ confirm: "ask", scripts: "all" });
const preview = RunMode.cases.preview.make({ showFiles: false });

const failingExecution = () =>
  Effect.succeed({
    output: Stream.empty,
    result: Effect.succeed(
      Result.fail({
        label: script.label,
        command: script.command,
        error: "Process exited with code 1",
      }),
    ),
  });

const unexpectedFinalizeExecution = () =>
  Effect.die(new Error("Finalize should not execute"));

const plannerFor = (planned: Plan) =>
  Planner.of({
    build: Effect.fn("Planner.build")(() => Effect.succeed(planned)),
    capturePublication: Effect.fn("Planner.capturePublication")(() =>
      Effect.die("Unexpected guarded capture"),
    ),
    capture: Effect.fn("Planner.capture")(() =>
      Effect.succeed({
        plan: planned,
        resolve: () => Effect.succeed({ apply: applyResult, files: [] }),
      }),
    ),
  });

const applier = Applier.of({
  apply: Effect.fn("Applier.apply")(() => Effect.succeed(applyResult)),
  publish: Effect.fn("Applier.publish")(() =>
    Effect.die("Unexpected publication"),
  ),
});

const finalizer = Finalizer.of({
  scripts: Effect.fn("Finalizer.scripts")(() => Effect.succeed([script])),
  executeScoped: unexpectedFinalizeExecution,
  collectNextSteps: Effect.fn("Finalizer.collectNextSteps")(() =>
    Effect.succeed([]),
  ),
});

// Records config writes so tests never touch a real project root.
const configureWith = (
  writeConfig: ConfigureService["Service"]["writeConfig"],
) =>
  ConfigureService.of({
    configPath: (root) => `${root}/stack.effect.json`,
    readConfig: Effect.fn("ConfigureService.readConfig")(() =>
      Effect.die("Unexpected config read"),
    ),
    readConfigDocument: Effect.fn("ConfigureService.readConfigDocument")(() =>
      Effect.die("Unexpected config read"),
    ),
    writeConfig,
  });

const scenario = ({
  planner = Layer.succeed(Planner, plannerFor(plan)),
  applier: applyLayer = Layer.succeed(Applier, applier),
  finalizer: finalizeLayer = Layer.succeed(Finalizer, finalizer),
  configure = Layer.succeed(
    ConfigureService,
    configureWith(() => Effect.void),
  ),
}: {
  planner?: Layer.Layer<Planner>;
  applier?: Layer.Layer<Applier>;
  finalizer?: Layer.Layer<Finalizer>;
  configure?: Layer.Layer<ConfigureService>;
} = {}) =>
  Layer.mergeAll(
    planner,
    applyLayer,
    finalizeLayer,
    configure,
    NodeServices.layer,
  );

const squashFailure = (exit: Exit.Exit<unknown, unknown>) => {
  if (!Exit.isFailure(exit)) {
    return assert.fail("Expected effect to fail");
  }

  return Cause.squash(exit.cause);
};

describe("ScaffoldPipeline", () => {
  it.effect(
    "should report only explicit skips even when a consented script fails",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          runScaffold(
            request,
            RunMode.cases.write.make({
              confirm: "assume-yes",
              scripts: "official-only",
            }),
          ),
        );

        assert.containSubset(squashFailure(exit), {
          _tag: "FinalizeScriptError",
        });

        const output = (yield* TestConsole.logLines).join("\n");
        assert.include(output, "Manual Resolution Needed");
        assert.include(
          output,
          "package.json (from workspace/root, package/app:deno-dev)",
        );
        assert.notInclude(output, "unchanged.json");
        assert.include(output, "official script ran");
      }).pipe(
        Effect.provide([
          scenario({
            planner: Layer.succeed(Planner, plannerFor(conflictPlan)),
            applier: Layer.succeed(Applier, {
              ...applier,
              apply: Effect.fn("Applier.apply")(({ apply }) => {
                assert.deepStrictEqual(apply.decisions, [
                  { path: RepositoryPath.make("package.json"), value: "skip" },
                ]);

                return Effect.succeed(
                  new ApplyResult({
                    ...emptyResultFields,
                    skipped: [
                      RepositoryPath.make("package.json"),
                      RepositoryPath.make("unchanged.json"),
                    ],
                  }),
                );
              }),
            }),
            finalizer: Layer.succeed(Finalizer, {
              ...finalizer,
              scripts: Effect.fn("Finalizer.scripts")(() =>
                Effect.succeed([{ ...script, command: "echo official" }]),
              ),

              executeScoped: Effect.fn("Finalizer.executeScoped")((current) =>
                Effect.succeed({
                  output: Stream.make("official script ran"),
                  result: Effect.succeed(
                    Result.fail({ ...current, error: "script failed" }),
                  ),
                }),
              ),
            }),
          }),
          TestConsole.layer,
        ]),
      ),
  );

  it.effect(
    "identifies the skipped tracer integration by target and path",
    () => {
      const path = RepositoryPath.make(
        "apps/api/src/observability/DevTools.ts",
      );

      const contributor = {
        targetKey: TargetKey.make("server/api"),
        moduleId: ModuleId.make("server-telemetry-otlp"),
      };

      const planned = new Plan({
        baseline: { ...baseline, paths: [{ _tag: "missing", path }] },
        outcomes: [
          {
            _tag: "complete",
            path,
            classification: "conflict",
            contents: "stock tracer",
          },
        ],
        conflicts: [
          { _tag: "completeFile", path, contributors: [contributor] },
        ],
      });

      return Effect.gen(function* () {
        yield* runScaffold(
          {
            ...request,
            config: new StackConfig({
              name: config.name,
              runtime: config.runtime,
              telemetry: { traces: true },
            }),
          },
          assumeYes,
        );
        assert.include(
          (yield* TestConsole.logLines).join("\n"),
          `${path} (from server/api:server-telemetry-otlp) — compose the existing tracer with the OTLP tracer`,
        );
      }).pipe(
        Effect.provide([
          scenario({
            planner: Layer.succeed(Planner, plannerFor(planned)),
            finalizer: Layer.succeed(Finalizer, {
              ...finalizer,
              scripts: Effect.fn("Finalizer.scripts")(() => Effect.succeed([])),
            }),
          }),
          TestConsole.layer,
        ]),
      );
    },
  );

  it.effect("should name the folder only for scripts outside the root", () =>
    Effect.gen(function* () {
      yield* runScaffold(request, assumeYes);

      const output = yield* TestConsole.logLines;
      assert.includeMembers(
        [...output],
        ["  Root: echo root (test)", "  Nested: echo nested (test, in pkg)"],
      );
    }).pipe(
      Effect.provide([
        scenario({
          finalizer: Layer.succeed(Finalizer, {
            ...finalizer,
            scripts: Effect.fn("Finalizer.scripts")(() =>
              Effect.succeed([
                { ...script, label: "Root", command: "echo root" },
                {
                  ...script,
                  label: "Nested",
                  command: "echo nested",
                  workdir: RepositoryPath.make("pkg"),
                },
              ]),
            ),
            executeScoped: Effect.fn("Finalizer.executeScoped")((current) =>
              Effect.succeed({
                output: Stream.empty,
                result: Effect.succeed(Result.succeed(current)),
              }),
            ),
          }),
        }),
        TestConsole.layer,
      ]),
    ),
  );

  it.effect(
    "should run only the chosen script when two choices share a serialized key",
    () =>
      Effect.gen(function* () {
        const deselected = {
          ...script,
          workdir: RepositoryPath.make("pkg"),
          command: "b::c",
        };

        const selected = {
          ...script,
          workdir: RepositoryPath.make("pkg::b"),
          command: "c",
        };

        const executed: Array<FinalizeScript> = [];

        yield* TestTerminal.inputKey("enter"); // Confirm Blueprint.
        yield* TestTerminal.inputKey("enter"); // Confirm Apply.
        yield* TestTerminal.inputKey("space"); // Deselect the first script.
        yield* TestTerminal.inputKey("enter"); // Run the other script.
        yield* runScaffold(
          request,
          RunMode.cases.write.make({ confirm: "ask", scripts: "prompt" }),
        ).pipe(
          Effect.provide(
            Layer.merge(
              scenario({
                finalizer: Layer.succeed(Finalizer, {
                  ...finalizer,
                  scripts: Effect.fn("Finalizer.scripts")(() =>
                    Effect.succeed([deselected, selected]),
                  ),

                  executeScoped: Effect.fn("Finalizer.executeScoped")(
                    (current) =>
                      Effect.sync(() => {
                        executed.push(current);

                        return {
                          output: Stream.empty,
                          result: Effect.succeed(Result.succeed(current)),
                        };
                      }),
                  ),
                }),
              }),
              terminalLayer,
            ),
          ),
        );

        assert.deepStrictEqual(executed, [selected]);
        // The cursor never reaches the second row, so its folder must be in the title.
        assert.include((yield* TestTerminal.output).join("\n"), "c, in pkg::b");
      }).pipe(Effect.provide([terminalLayer, TestConsole.layer])),
  );

  it.effect(
    "should report partial Apply and withhold Finalize after a write failure",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(runScaffold(request, assumeYes));
        const failure = squashFailure(exit);

        assert.instanceOf(failure, Error);
        assert.include(failure.message, "Finalize did not run.");
        assert.include(failure.message, "Created: src/index.ts");
        assert.include(
          failure.message,
          "Failed: package.json: Permission denied",
        );
      }).pipe(
        Effect.provide(
          scenario({
            applier: Layer.succeed(Applier, {
              ...applier,
              apply: Effect.fn("Applier.apply")(() =>
                Effect.succeed(
                  new ApplyResult({
                    ...emptyResultFields,
                    created: [RepositoryPath.make("src/index.ts")],
                    failed: [
                      {
                        path: RepositoryPath.make("package.json"),
                        reason: "Permission denied",
                        causes: [],
                      },
                    ],
                  }),
                ),
              ),
            }),
          }),
        ),
      ),
  );

  for (const cleanupFailed of [true, false]) {
    it.effect(
      `should report partial publication and withhold Finalize ${cleanupFailed ? "with" : "without"} staging residue`,
      () =>
        Effect.gen(function* () {
          const landed = RepositoryPath.make("package.json");
          const pending = RepositoryPath.make("src/index.ts");
          const fs = yield* FileSystem.FileSystem;
          const repositoryRoot = yield* fs.makeTempDirectoryScoped();

          const guardedRequest = {
            ...request,
            repositoryRoot,
            guarded: true,
          } as const;

          const changed = RepositoryPath.make("README.md");
          const directory = RepositoryPath.make("src");
          const stage = RepositoryPath.make(".stack-effect-temp");

          const cause = new Error(
            "Permission denied removing staging directory",
          );

          const failure = new PublicationError({
            message: "Publication stopped.",
            changes: [{ path: changed, kind: "modified" }],
            partialResult: new ApplyResult({
              ...emptyResultFields,
              created: [landed],
            }),
            unattempted: [pending],
            directories: cleanupFailed ? [directory, stage] : [directory],
            cleanup: cleanupFailed ? { path: stage, cause } : undefined,
          });

          const exit = yield* Effect.exit(
            runScaffold(guardedRequest, assumeYes).pipe(
              Effect.provide(
                scenario({
                  planner: Planner.layer.pipe(
                    Layer.provide(
                      Layer.mergeAll(
                        CatalogReader.fromFragments([]),
                        NodeServices.layer,
                        NodeCrypto.layer,
                      ),
                    ),
                    Layer.orDie,
                  ),
                  applier: Layer.succeed(Applier, {
                    ...applier,
                    publish: Effect.fn("Applier.publish")(() =>
                      Effect.fail(failure),
                    ),
                  }),
                }),
              ),
            ),
          );

          const error = squashFailure(exit);
          assert.instanceOf(error, Error);
          const rows = error.message.split("\n").map((line) => line.trim());
          assert.includeMembers(rows, [
            "Publication stopped. Finalize did not run.",
            `Created: ${landed}`,
            `Changed: ${changed} (modified)`,
            `Unattempted: ${pending}`,
            `Directory left: ${directory}`,
            "Replan and try again.",
          ]);
          assert.deepStrictEqual(
            rows.filter((row) => row.includes(stage)),
            cleanupFailed
              ? [`Directory left: ${stage} (staging cleanup failed)`]
              : [],
          );

          assert.isFalse(rows.some((row) => row.startsWith("Failed:")));
          assert.strictEqual(error.cause, cleanupFailed ? cause : undefined);
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    );
  }

  it.effect("should save the config only after Apply writes every file", () =>
    Effect.gen(function* () {
      const written: Array<string> = [];

      const created = new ApplyResult({
        ...emptyResultFields,
        created: [RepositoryPath.make("package.json")],
      });

      const failed = new ApplyResult({
        ...emptyResultFields,
        failed: [
          {
            path: RepositoryPath.make("package.json"),
            reason: "Permission denied",
            causes: [],
          },
        ],
      });

      const run = (
        result: ApplyResult,
        writeConfig: ConfigureService["Service"]["writeConfig"],
      ) =>
        Effect.exit(runScaffold(request, assumeYes)).pipe(
          Effect.provide(
            scenario({
              applier: Layer.succeed(Applier, {
                ...applier,
                apply: Effect.fn("Applier.apply")(() => Effect.succeed(result)),
              }),
              finalizer: Layer.succeed(Finalizer, {
                ...finalizer,
                scripts: Effect.fn("Finalizer.scripts")(() =>
                  Effect.succeed([]),
                ),
              }),
              configure: Layer.succeed(
                ConfigureService,
                configureWith(writeConfig),
              ),
            }),
          ),
        );

      const record: ConfigureService["Service"]["writeConfig"] = (root) =>
        Effect.sync(() => {
          written.push(root);
        });

      yield* run(failed, record);
      assert.deepStrictEqual(written, []);

      assert.isTrue(Exit.isSuccess(yield* run(created, record)));
      assert.deepStrictEqual(written, [request.repositoryRoot]);

      const error = squashFailure(
        yield* run(created, () =>
          Effect.fail(
            PlatformError.systemError({
              _tag: "PermissionDenied",
              module: "FileSystem",
              method: "writeFileString",
            }),
          ),
        ),
      );

      assert.instanceOf(error, Error);
      assert.include(
        error.message,
        "Could not write stack.effect.json after Apply. Finalize did not run.",
      );
      assert.include(error.message, "Created: package.json");
    }).pipe(Effect.provide(TestConsole.layer)),
  );

  it.effect("should show catalog next steps when there are no scripts", () =>
    Effect.gen(function* () {
      yield* runScaffold(request, assumeYes);

      const output = (yield* TestConsole.logLines).join("\n");
      assert.include(output, "Open the generated app");
      assert.notInclude(output, "Finalize scripts:");
    }).pipe(
      Effect.provide([
        scenario({
          finalizer: Layer.succeed(Finalizer, {
            ...finalizer,
            scripts: Effect.fn("Finalizer.scripts")(() => Effect.succeed([])),
            collectNextSteps: Effect.fn("Finalizer.collectNextSteps")(() =>
              Effect.succeed(["Open the generated app"]),
            ),
          }),
        }),
        TestConsole.layer,
      ]),
    ),
  );

  it.effect(
    "should ask before overriding each conflicted path when applying interactively",
    () =>
      Effect.gen(function* () {
        const decisions: Array<Apply["decisions"]> = [];
        yield* Effect.gen(function* () {
          yield* TestTerminal.inputKey("enter"); // Continue with these changes
          yield* TestTerminal.inputKey("enter"); // Conflict at package.json: keep default skip
          yield* TestTerminal.inputKey("enter"); // Apply changes

          return yield* Effect.exit(runScaffold(request, ask));
        }).pipe(
          Effect.provide(
            Layer.merge(
              scenario({
                planner: Layer.succeed(Planner, plannerFor(conflictPlan)),
                applier: Layer.succeed(Applier, {
                  ...applier,
                  apply: Effect.fn("Applier.apply")(({ apply }) => {
                    decisions.push(apply.decisions);

                    return Effect.succeed(applyResult);
                  }),
                }),
                finalizer: Layer.succeed(Finalizer, {
                  ...finalizer,

                  executeScoped: failingExecution,
                }),
              }),
              terminalLayer,
            ),
          ),
        );

        const conflictPrompt = (yield* TestTerminal.output).find((frame) =>
          frame.includes(
            "Conflict at package.json: completeFile (from workspace/root), scripts (from package/app:deno-dev). Override?",
          ),
        );

        assert.deepStrictEqual(decisions, [
          [{ path: RepositoryPath.make("package.json"), value: "skip" }],
        ]);
        // The prompt shows the formatted Plan it asks about.
        assert.include(conflictPrompt, "Plan");
      }).pipe(Effect.provide([terminalLayer, TestConsole.layer])),
  );

  it.effect(
    "should show what an override writes before asking about a conflict",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(`${root}/package.json`, '{"name":"app"}\n');
        const resolved: Array<Apply["decisions"]> = [];

        yield* Effect.gen(function* () {
          yield* TestTerminal.inputKey("enter"); // Continue with these changes
          yield* TestTerminal.inputKey("enter"); // Conflict at package.json: keep default skip
          yield* TestTerminal.inputKey("enter"); // Apply changes

          return yield* runScaffold({ ...request, repositoryRoot: root }, ask);
        }).pipe(
          Effect.provide(
            Layer.merge(
              scenario({
                planner: Layer.succeed(Planner, {
                  ...plannerFor(conflictPlan),
                  capture: Effect.fn("Planner.capture")(() =>
                    Effect.succeed({
                      plan: conflictPlan,
                      resolve: (decisions: Apply["decisions"]) => {
                        resolved.push(decisions);

                        return Effect.succeed({
                          apply: applyResult,
                          files: decisions.some(
                            ({ value }) => value === "override",
                          )
                            ? [
                                {
                                  path: RepositoryPath.make("package.json"),
                                  contents: '{"name":"app","private":true}\n',
                                  status: "modified" as const,
                                },
                              ]
                            : [],
                        });
                      },
                    }),
                  ),
                }),
                finalizer: Layer.succeed(Finalizer, {
                  ...finalizer,
                  scripts: Effect.fn("Finalizer.scripts")(() =>
                    Effect.succeed([]),
                  ),
                }),
              }),
              terminalLayer,
            ),
          ),
        );

        const conflictPrompt = (yield* TestTerminal.output).find((frame) =>
          frame.includes("Conflict at package.json"),
        );

        // The diff previews this path's override alone, before the user decides.
        assert.deepStrictEqual(resolved, [
          [{ path: RepositoryPath.make("package.json"), value: "override" }],
        ]);
        assert.include(conflictPrompt, "+++ package.json (override)");
        assert.include(conflictPrompt, '-{"name":"app"}');
        assert.include(conflictPrompt, '+{"name":"app","private":true}');
      }).pipe(
        Effect.scoped,
        Effect.provide([TestConsole.layer, NodeServices.layer, terminalLayer]),
      ),
  );

  it.effect(
    "should keep skip available when an override cannot be previewed",
    () =>
      Effect.gen(function* () {
        const decisions: Array<Apply["decisions"]> = [];

        const exit = yield* Effect.gen(function* () {
          yield* TestTerminal.inputKey("enter"); // Continue with these changes
          yield* TestTerminal.inputKey("enter"); // Conflict at package.json: keep default skip
          yield* TestTerminal.inputKey("enter"); // Apply changes

          return yield* Effect.exit(runScaffold(request, ask));
        }).pipe(
          Effect.provide(
            Layer.merge(
              scenario({
                planner: Layer.succeed(Planner, {
                  ...plannerFor(conflictPlan),
                  capture: Effect.fn("Planner.capture")(() =>
                    Effect.succeed({
                      plan: conflictPlan,
                      resolve: (resolving: Apply["decisions"]) =>
                        resolving.some(({ value }) => value === "override")
                          ? Effect.fail(
                              new ApplyError({
                                message: "Missing JSX slot",
                              }),
                            )
                          : Effect.succeed({ apply: applyResult, files: [] }),
                    }),
                  ),
                }),
                applier: Layer.succeed(Applier, {
                  ...applier,
                  apply: Effect.fn("Applier.apply")(({ apply }) => {
                    decisions.push(apply.decisions);

                    return Effect.succeed(applyResult);
                  }),
                }),
                finalizer: Layer.succeed(Finalizer, {
                  ...finalizer,
                  scripts: Effect.fn("Finalizer.scripts")(() =>
                    Effect.succeed([]),
                  ),
                }),
              }),
              terminalLayer,
            ),
          ),
        );

        const conflictPrompt = (yield* TestTerminal.output).find((frame) =>
          frame.includes("Conflict at package.json"),
        );

        assert.isTrue(Exit.isSuccess(exit));
        assert.include(conflictPrompt, "Missing JSX slot");
        assert.include(conflictPrompt, "Answer No to skip this path.");
        assert.deepStrictEqual(decisions, [
          [{ path: RepositoryPath.make("package.json"), value: "skip" }],
        ]);
      }).pipe(Effect.provide([terminalLayer, TestConsole.layer])),
  );

  it.effect(
    "should not preview overrides when conflicts are decided without a prompt",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(runScaffold(request, assumeYes));

        assert.isTrue(Exit.isSuccess(exit));
      }).pipe(
        Effect.provide(
          scenario({
            planner: Layer.succeed(Planner, {
              ...plannerFor(conflictPlan),
              capture: Effect.fn("Planner.capture")(() =>
                Effect.succeed({
                  plan: conflictPlan,
                  resolve: () => Effect.die("Unexpected override preview"),
                }),
              ),
            }),
            finalizer: Layer.succeed(Finalizer, {
              ...finalizer,
              scripts: Effect.fn("Finalizer.scripts")(() => Effect.succeed([])),
            }),
          }),
        ),
      ),
  );

  it.effect(
    "should reject incompatible required dependencies without an override prompt",
    () =>
      Effect.gen(function* () {
        // Interactive mode confirms the Plan, then fails without asking to override.
        yield* TestTerminal.inputKey("enter");
        const exit = yield* Effect.exit(runScaffold(request, ask));

        const failure = squashFailure(exit);
        assert.containSubset(failure, { _tag: "DependencyConflict" });
        // Each dependency names the contributor that requires its version.
        assert.include(
          String(failure),
          'foldkit (declared "0.1.0", requires "0.2.0") (from package/app:deno-dev)',
        );
        assert.include(
          String(failure),
          'effect (declared "4.0.0", requires "4.1.7") (from workspace/root)',
        );
      }).pipe(
        Effect.provide(
          Layer.merge(
            scenario({
              planner: Layer.succeed(
                Planner,
                plannerFor(
                  new Plan({
                    baseline: conflictPlan.baseline,
                    outcomes: conflictPlan.outcomes,
                    conflicts: [
                      {
                        _tag: "dependencies",
                        contributors: [denoDev],
                        path: RepositoryPath.make("package.json"),
                        section: "dependencies",
                        name: "foldkit",
                        currentVersion: "0.1.0",
                        requiredVersion: "0.2.0",
                      },
                      {
                        _tag: "dependencies",
                        contributors: [workspace],
                        path: RepositoryPath.make("package.json"),
                        section: "dependencies",
                        name: "effect",
                        currentVersion: "4.0.0",
                        requiredVersion: "4.1.7",
                      },
                    ],
                  }),
                ),
              ),
              applier: Layer.succeed(Applier, {
                ...applier,
                apply: Effect.fn("Applier.apply")(() =>
                  Effect.die(new Error("dependency conflicts must fail first")),
                ),
              }),
              finalizer: Layer.succeed(Finalizer, {
                ...finalizer,

                executeScoped: failingExecution,
              }),
            }),
            terminalLayer,
          ),
        ),
      ),
  );

  it.effect(
    "should run later finalize scripts and report an earlier failure",
    () =>
      Effect.gen(function* () {
        const later = {
          ...script,
          label: "Later finalize",
          command: "echo ready",
        };

        const exit = yield* Effect.exit(
          runScaffold(request, assumeYes).pipe(
            Effect.provide(
              scenario({
                finalizer: Layer.succeed(Finalizer, {
                  ...finalizer,
                  scripts: Effect.fn("Finalizer.scripts")(() =>
                    Effect.succeed([script, later]),
                  ),

                  executeScoped: Effect.fn("Finalizer.executeScoped")(
                    (
                      current: FinalizeScript,
                    ): Effect.Effect<FinalizeExecution> =>
                      current.command === script.command
                        ? failingExecution()
                        : Effect.succeed({
                            output: Stream.make("later script finished"),
                            result: Effect.succeed(Result.succeed(later)),
                          }),
                  ),
                }),
              }),
            ),
          ),
        );

        assert.containSubset(squashFailure(exit), {
          _tag: "FinalizeScriptError",
          failed: 1,
        });
        const output = (yield* TestConsole.logLines).join("\n");
        assert.include(output, "later script finished");
        assert.include(output, "Process exited with code 1");
        assert.isBelow(
          output.indexOf("Process exited with code 1"),
          output.indexOf("later script finished"),
        );
      }).pipe(Effect.provide(TestConsole.layer)),
  );

  it.effect("should fail before rendering a preview when Resolve fails", () =>
    Effect.gen(function* () {
      const failure = new ApplyError({
        message: "Could not resolve the captured Plan",
      });

      const exit = yield* Effect.exit(runScaffold(request, preview)).pipe(
        Effect.provide(
          scenario({
            planner: Layer.succeed(Planner, {
              ...plannerFor(plan),
              capture: Effect.fn("Planner.capture")(() =>
                Effect.succeed({
                  plan,
                  resolve: () => Effect.fail(failure),
                }),
              ),
            }),
          }),
        ),
      );

      assert.containSubset(squashFailure(exit), { _tag: "ApplyError" });
      assert.notInclude(
        (yield* TestConsole.logLines).join("\n"),
        "No changes written.",
      );
    }).pipe(Effect.provide(TestConsole.layer)),
  );
});

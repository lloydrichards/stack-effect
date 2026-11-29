import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import {
  Apply,
  ApplyError,
  ApplyResult,
  PublicationError,
} from "@repo/domain/Apply";
import type { MaterializedApply } from "@repo/domain/Apply";
import { Blueprint } from "@repo/domain/Blueprint";
import type { FinalizeScript } from "@repo/domain/Finalize";
import { Plan, RepositoryPath } from "@repo/domain/Plan";
import { StackConfig } from "@repo/domain/StackConfig";
import { Applier } from "@repo/scaffold/Apply";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import * as MockTerminal from "@repo/tui/test/MockTerminal";
import { Cause, Effect, Exit, Layer, Result, Stream } from "effect";
import { TestConsole } from "effect/testing";
import { RunMode } from "../../src/lib/runMode";
import { ScaffoldPipeline } from "../../src/service/ScaffoldPipeline";

const blueprint = new Blueprint({ nodes: [], edges: [] });
const baseline = { root: "/tmp/pipeline-app", paths: [] };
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
    { _tag: "completeFile", path: RepositoryPath.make("package.json") },
    {
      _tag: "scripts",
      path: RepositoryPath.make("package.json"),
      name: "test",
    },
  ],
});
const applyResult = new ApplyResult({
  created: [],
  modified: [],
  skipped: [],
  failed: [],
});
const config = new StackConfig({
  name: "pipeline-app",
  runtime: { _tag: "bun" },
});
const script = {
  label: "Failing finalize",
  command: "exit 1",
  workdir: ".",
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

const layerWithServices = ({
  plan: planned = plan,
  scripts = [script],
  materialize = () => Effect.succeed({ apply: applyResult, files: [] }),
  apply = () => Effect.succeed(applyResult),
  publish = () => Effect.die("Unexpected publication"),
  executeScoped,
  nextSteps = [],
}: {
  plan?: Plan;
  scripts?: ReadonlyArray<FinalizeScript>;
  materialize?: (apply: Apply) => Effect.Effect<MaterializedApply, ApplyError>;
  apply?: (typeof Applier.Service)["apply"];
  publish?: (typeof Applier.Service)["publish"];
  executeScoped: (typeof Finalizer.Service)["executeScoped"];
  nextSteps?: ReadonlyArray<string>;
}) =>
  Layer.mergeAll(
    ScaffoldPipeline.layer,
    Layer.succeed(Planner, {
      build: () => Effect.succeed(planned),
      capture: () =>
        Effect.succeed({
          plan: planned,
          resolve: (decisions) =>
            materialize(new Apply({ plan: planned, decisions })),
        }),
    }),
    Layer.succeed(Applier, {
      apply,
      publish,
    }),
    Layer.succeed(Finalizer, {
      scripts: () => Effect.succeed(scripts),
      executeScoped,
      collectNextSteps: () => Effect.succeed(nextSteps),
    }),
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
        const pipeline = yield* ScaffoldPipeline;
        const exit = yield* Effect.exit(
          pipeline.run(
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
        assert.include(output, "package.json");
        assert.notInclude(output, "unchanged.json");
        assert.include(output, "official script ran");
        assert.notInclude(output, "custom script ran");
      }).pipe(
        Effect.provide(
          layerWithServices({
            plan: conflictPlan,
            scripts: [
              { ...script, command: "echo official" },
              { ...script, command: "echo custom", source: "acme" },
            ],
            apply: ({ apply }) => {
              assert.deepStrictEqual(apply.decisions, [
                { path: RepositoryPath.make("package.json"), value: "skip" },
              ]);
              return Effect.succeed(
                new ApplyResult({
                  ...applyResult,
                  skipped: [
                    RepositoryPath.make("package.json"),
                    RepositoryPath.make("unchanged.json"),
                  ],
                }),
              );
            },
            executeScoped: (current) =>
              Effect.succeed({
                output: Stream.make(
                  current.command === "echo official"
                    ? "official script ran"
                    : "custom script ran",
                ),
                result: Effect.succeed(
                  Result.fail({ ...current, error: "script failed" }),
                ),
              }),
          }),
        ),
        Effect.provide(TestConsole.layer),
      ),
  );

  it.effect(
    "should run only the chosen script when two choices share a serialized key",
    () =>
      Effect.gen(function* () {
        const deselected = { ...script, workdir: "a", command: "b::c" };
        const selected = { ...script, workdir: "a::b", command: "c" };
        const executed: Array<FinalizeScript> = [];

        yield* MockTerminal.inputKey("enter"); // Confirm Blueprint.
        yield* MockTerminal.inputKey("enter"); // Confirm Apply.
        yield* MockTerminal.inputKey("space"); // Deselect the first script.
        yield* MockTerminal.inputKey("enter"); // Run the other script.
        yield* ScaffoldPipeline.use((pipeline) =>
          pipeline.run(
            request,
            RunMode.cases.write.make({ confirm: "ask", scripts: "prompt" }),
          ),
        ).pipe(
          Effect.provide(
            Layer.merge(
              layerWithServices({
                scripts: [deselected, selected],
                executeScoped: (current) =>
                  Effect.sync(() => {
                    executed.push(current);
                    return {
                      output: Stream.empty,
                      result: Effect.succeed(Result.succeed(current)),
                    };
                  }),
              }),
              MockTerminal.layer,
            ),
          ),
        );

        assert.deepStrictEqual(executed, [selected]);
      }).pipe(
        Effect.provide(MockTerminal.layer),
        Effect.provide(TestConsole.layer),
      ),
  );

  it.effect(
    "should report partial Apply and withhold Finalize after a write failure",
    () =>
      Effect.gen(function* () {
        const pipeline = yield* ScaffoldPipeline;
        const exit = yield* Effect.exit(pipeline.run(request, assumeYes));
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
          layerWithServices({
            apply: () =>
              Effect.succeed(
                new ApplyResult({
                  ...applyResult,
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
            executeScoped: unexpectedFinalizeExecution,
          }),
        ),
      ),
  );

  it.effect("should report partial publication and withhold Finalize", () =>
    Effect.gen(function* () {
      const landed = RepositoryPath.make("package.json");
      const pending = RepositoryPath.make("src/index.ts");
      const resolved = {
        apply: new ApplyResult({
          ...applyResult,
          created: [landed, pending],
        }),
        files: [
          { path: landed, status: "created" as const, contents: "{}\n" },
          { path: pending, status: "created" as const, contents: "" },
        ],
      };
      const failure = new PublicationError({
        message: "Publication stopped. Finalize did not run.",
        changes: [],
        partialResult: new ApplyResult({
          ...applyResult,
          created: [landed],
        }),
        unattempted: [pending],
        directories: [],
      });

      const exit = yield* Effect.exit(
        ScaffoldPipeline.use((pipeline) =>
          pipeline.run(
            { ...request, guarded: true, configContents: "{}" },
            assumeYes,
          ),
        ).pipe(
          Effect.provide(
            layerWithServices({
              materialize: () => Effect.succeed(resolved),
              apply: () => Effect.die("Legacy Apply should not execute"),
              publish: (input) => {
                assert.strictEqual(input.resolved, resolved);
                assert.strictEqual(
                  input.repositoryRoot,
                  request.repositoryRoot,
                );
                return Effect.fail(failure);
              },
              executeScoped: unexpectedFinalizeExecution,
            }),
          ),
        ),
      );

      assert.strictEqual(squashFailure(exit), failure);
    }),
  );

  it.effect("should show catalog next steps when there are no scripts", () =>
    Effect.gen(function* () {
      const pipeline = yield* ScaffoldPipeline;
      yield* pipeline.run(request, assumeYes);

      const output = (yield* TestConsole.logLines).join("\n");
      assert.include(output, "Open the generated app");
      assert.notInclude(output, "Finalize scripts:");
    }).pipe(
      Effect.provide(
        layerWithServices({
          scripts: [],
          nextSteps: ["Open the generated app"],
          executeScoped: unexpectedFinalizeExecution,
        }),
      ),
      Effect.provide(TestConsole.layer),
    ),
  );

  it.effect(
    "should ask before overriding each conflicted path when applying interactively",
    () =>
      Effect.gen(function* () {
        const decisions: Array<Apply["decisions"]> = [];
        yield* Effect.gen(function* () {
          yield* MockTerminal.inputKey("enter"); // Continue with these changes
          yield* MockTerminal.inputKey("enter"); // Conflict at package.json: keep default skip
          yield* MockTerminal.inputKey("enter"); // Apply changes
          const pipeline = yield* ScaffoldPipeline;
          return yield* Effect.exit(pipeline.run(request, ask));
        }).pipe(
          Effect.provide(
            Layer.merge(
              layerWithServices({
                plan: conflictPlan,
                apply: ({ apply }) => {
                  decisions.push(apply.decisions);
                  return Effect.succeed(applyResult);
                },
                executeScoped: failingExecution,
              }),
              MockTerminal.layer,
            ),
          ),
        );
        const conflictPrompt = (yield* TestConsole.logLines)
          .map(String)
          .find((frame) =>
            frame.includes(
              "Conflict at package.json (completeFile, scripts). Override?",
            ),
          );

        assert.deepStrictEqual(decisions, [
          [{ path: RepositoryPath.make("package.json"), value: "skip" }],
        ]);
        // The prompt shows the formatted Plan it asks about.
        assert.include(conflictPrompt, "Plan");
      }).pipe(Effect.provide(TestConsole.layer)),
  );

  for (const yes of [true, false]) {
    it.effect(
      `should reject incompatible required dependencies before applying in ${yes ? "automatic" : "interactive"} mode`,
      () =>
        Effect.gen(function* () {
          // Interactive mode confirms the Plan, then fails without asking to override.
          if (!yes) yield* MockTerminal.inputKey("enter");
          const pipeline = yield* ScaffoldPipeline;
          const exit = yield* Effect.exit(
            pipeline.run(request, yes ? assumeYes : ask),
          );

          assert.containSubset(squashFailure(exit), {
            _tag: "DependencyConflict",
            message:
              'Cannot apply modules with required dependency conflicts at package.json: foldkit (declared "0.1.0", requires "0.2.0"). Resolve the dependency versions before applying these modules.',
          });
        }).pipe(
          Effect.provide(
            Layer.merge(
              layerWithServices({
                plan: new Plan({
                  ...conflictPlan,
                  conflicts: [
                    {
                      _tag: "dependencies",
                      path: RepositoryPath.make("package.json"),
                      section: "dependencies",
                      name: "foldkit",
                      currentVersion: "0.1.0",
                      requiredVersion: "0.2.0",
                    },
                  ],
                }),
                apply: () =>
                  Effect.die(new Error("dependency conflicts must fail first")),
                executeScoped: failingExecution,
              }),
              MockTerminal.layer,
            ),
          ),
        ),
    );
  }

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
          ScaffoldPipeline.use((pipeline) =>
            pipeline.run(request, assumeYes),
          ).pipe(
            Effect.provide(
              layerWithServices({
                scripts: [script, later],
                executeScoped: (current) =>
                  current.command === script.command
                    ? failingExecution()
                    : Effect.succeed({
                        output: Stream.make("later script finished"),
                        result: Effect.succeed(Result.succeed(later)),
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
      const exit = yield* Effect.gen(function* () {
        const pipeline = yield* ScaffoldPipeline;
        return yield* Effect.exit(pipeline.run(request, preview));
      }).pipe(
        Effect.provide(
          layerWithServices({
            materialize: () => Effect.fail(failure),
            executeScoped: unexpectedFinalizeExecution,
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

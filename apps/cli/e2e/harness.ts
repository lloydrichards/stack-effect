/**
 * CLI Acceptance Test Harness
 *
 * A BDD-style DSL for testing the stack-effect CLI end-to-end.
 * Uses a "test container" pattern where each scenario gets an isolated
 * workspace that is automatically cleaned up via Effect scoping.
 *
 * @example
 * ```typescript
 * it.effect("init creates a buildable project", () =>
 *   Effect.gen(function* () {
 *     const cli = yield* CLI
 *
 *     yield* cli.run("init", "my-app", "--yes")
 *     yield* cli.expectExitCode(0)
 *
 *     yield* cli.withinProject("my-app", function* (project) {
 *       yield* project.install()
 *       yield* project.expectBuildSucceeds()
 *       yield* project.expectLintPasses()
 *     })
 *   }).pipe(Effect.provide(CLI.Live))
 * )
 * ```
 */

import { NodeServices } from "@effect/platform-node";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Predicate,
  type Schema,
  Scope,
  Stream,
} from "effect";
import { ChildProcess } from "effect/process";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

export type CommandResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

/** Run a shell command in `cwd`, with temporary files kept under `tempDir`. */
export const spawnCommand = (
  spawner: ChildProcessSpawner["Service"],
  args: ReadonlyArray<string>,
  cwd: string,
  tempDir: string,
) => {
  const command = ChildProcess.make(args.join(" "), [], {
    cwd,
    env: {
      TMPDIR: tempDir,
      XDG_CONFIG_HOME: tempDir,
      NX_DAEMON: "false",
      npm_config_min_release_age: "1",
      pnpm_config_frozen_lockfile: "false",
      pnpm_config_minimum_release_age: "0",
    },
    extendEnv: true,
    shell: true,
    stdin: "ignore",
  });

  return Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(command);

      const [stdout, stderr, exitCode] = yield* Effect.all([
        Stream.mkString(Stream.decodeText(handle.stdout)),
        Stream.mkString(Stream.decodeText(handle.stderr)),
        handle.exitCode,
      ]);

      return { exitCode: exitCode, stdout, stderr };
    }),
  ).pipe(Effect.orDie);
};

class WorkspaceContainer extends Context.Service<WorkspaceContainer>()(
  "e2e/WorkspaceContainer",
  {
    make: Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const scope = yield* Scope.Scope;

      const dir = yield* fs.makeTempDirectory({
        prefix: "stack-effect-e2e-",
      });

      const tempDir = yield* fs.makeTempDirectory({
        directory: dir,
        prefix: "process-",
      });

      yield* Scope.addFinalizer(
        scope,
        fs.remove(dir, { recursive: true }).pipe(
          Effect.tap(() => Effect.log(`Cleaned workspace: ${dir}`)),
          Effect.orDie,
        ),
      );

      // Generated projects and bunx run outside the repo. Reuse its install
      // policy to avoid resolving packages midway through a release.
      const bunfig = yield* path.fromFileUrl(
        new URL("../../../bunfig.toml", import.meta.url),
      );

      yield* fs.copyFile(bunfig, path.join(tempDir, ".bunfig.toml"));
      yield* Effect.log(`Created workspace: ${dir}`);

      return { dir, tempDir };
    }).pipe(Effect.orDie),
  },
) {
  static readonly layer = Layer.effect(
    WorkspaceContainer,
    WorkspaceContainer.make,
  ).pipe(Layer.provide(NodeServices.layer));
}

type ProjectContext = {
  readonly dir: string;
  readonly install: () => Effect.Effect<CommandResult>;
  readonly expectInstallSucceeds: () => Effect.Effect<void>;
  readonly exec: (
    ...args: ReadonlyArray<string>
  ) => Effect.Effect<CommandResult>;
  readonly expectBuildSucceeds: (
    packageManager?: "bun" | "npm" | "pnpm",
  ) => Effect.Effect<void>;
  readonly expectLintPasses: () => Effect.Effect<void>;
  readonly expectFormatPasses: () => Effect.Effect<void>;
  readonly expectTypeCheckPasses: (
    packageManager?: "bun" | "npm" | "pnpm",
  ) => Effect.Effect<void>;
  readonly expectTestsPasses: () => Effect.Effect<void>;
  readonly expectCommandSucceeds: (
    label: string,
    ...args: ReadonlyArray<string>
  ) => Effect.Effect<void>;
  readonly writeFile: (
    relativePath: string,
    contents: string,
  ) => Effect.Effect<void>;
  readonly expectFileExists: (relativePath: string) => Effect.Effect<void>;
  readonly expectFileNotExists: (relativePath: string) => Effect.Effect<void>;
  readonly expectFileContaining: (
    relativePath: string,
    pattern: string | RegExp,
  ) => Effect.Effect<void>;
  readonly expectFileNotContaining: (
    relativePath: string,
    pattern: string | RegExp,
  ) => Effect.Effect<void>;
  readonly expectDirectoryContains: (
    relativePath: string,
    entries: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
  readonly expectDirectoryExactly: (
    relativePath: string,
    entries: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
};

const makeProjectContext = (
  projectDir: string,
  fs: FileSystem.FileSystem,
  path: Path.Path,
  spawner: ChildProcessSpawner["Service"],
  tempDir: string,
): ProjectContext => {
  const run = (args: ReadonlyArray<string>) =>
    spawnCommand(spawner, args, projectDir, tempDir);

  const assertCommand = (label: string, ...args: ReadonlyArray<string>) =>
    run(args).pipe(
      Effect.flatMap((r) =>
        r.exitCode === 0
          ? Effect.void
          : Effect.die(
              new Error(
                `${label} failed (exit ${r.exitCode})\nstdout: ${r.stdout.slice(0, 500)}\nstderr: ${r.stderr.slice(0, 500)}`,
              ),
            ),
      ),
    );

  return {
    dir: projectDir,
    install: () => run(["bun", "install"]),
    expectInstallSucceeds: () => assertCommand("Install", "bun", "install"),
    exec: (...args) => run(args),
    expectBuildSucceeds: (packageManager = "bun") =>
      assertCommand("Build", packageManager, "run", "build"),
    expectLintPasses: () => assertCommand("Lint", "bun", "lint"),
    expectFormatPasses: () => assertCommand("Format", "bun", "format:check"),
    expectTypeCheckPasses: (packageManager = "bun") =>
      assertCommand("TypeCheck", packageManager, "run", "type-check"),
    expectTestsPasses: () => assertCommand("Tests", "bun", "run", "test"),
    expectCommandSucceeds: assertCommand,
    writeFile: Effect.fnUntraced(function* (relativePath, contents) {
      const filePath = path.join(projectDir, relativePath);
      yield* fs.makeDirectory(path.dirname(filePath), { recursive: true });
      yield* fs.writeFileString(filePath, contents);
    }, Effect.orDie),

    expectFileExists: (relativePath) =>
      fs.exists(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((exists) =>
          exists
            ? Effect.void
            : Effect.die(new Error(`Expected file to exist: ${relativePath}`)),
        ),
        Effect.orDie,
      ),

    expectFileNotExists: (relativePath) =>
      fs.exists(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((exists) =>
          exists
            ? Effect.die(
                new Error(`Expected file NOT to exist: ${relativePath}`),
              )
            : Effect.void,
        ),
        Effect.orDie,
      ),

    expectFileContaining: (relativePath, pattern) =>
      fs.readFileString(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((content) => {
          const matches =
            typeof pattern === "string"
              ? content.includes(pattern)
              : pattern.test(content);

          return matches
            ? Effect.void
            : Effect.die(
                new Error(
                  `File ${relativePath} does not match pattern: ${pattern}`,
                ),
              );
        }),
        Effect.orDie,
      ),

    expectFileNotContaining: (relativePath, pattern) =>
      fs.readFileString(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((content) => {
          const matches =
            typeof pattern === "string"
              ? content.includes(pattern)
              : pattern.test(content);

          return matches
            ? Effect.die(
                new Error(
                  `File ${relativePath} unexpectedly matches pattern: ${pattern}`,
                ),
              )
            : Effect.void;
        }),
        Effect.orDie,
      ),

    expectDirectoryContains: (relativePath, entries) =>
      fs.readDirectory(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((dirEntries) => {
          for (const entry of entries) {
            if (!dirEntries.includes(entry)) {
              return Effect.die(
                new Error(
                  `Directory ${relativePath} missing entry: ${entry}. Found: ${dirEntries.join(", ")}`,
                ),
              );
            }
          }

          return Effect.void;
        }),
        Effect.orDie,
      ),

    expectDirectoryExactly: (relativePath, entries) =>
      fs.readDirectory(path.join(projectDir, relativePath)).pipe(
        Effect.flatMap((dirEntries) => {
          const actual = [...dirEntries].sort();
          const expected = [...entries].sort();

          const matches =
            actual.length === expected.length &&
            actual.every((entry, index) => entry === expected[index]);

          return matches
            ? Effect.void
            : Effect.die(
                new Error(
                  `Directory ${relativePath} expected exactly: ${expected.join(", ")}. Found: ${actual.join(", ")}`,
                ),
              );
        }),
        Effect.orDie,
      ),
  };
};

const cliEntrypoint = new URL("./entrypoint.ts", import.meta.url).pathname;

export class CLI extends Context.Service<CLI>()("e2e/CLI", {
  make: Effect.gen(function* () {
    const container = yield* WorkspaceContainer;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner;
    const workdir = container.dir;

    const run = (args: ReadonlyArray<string>) =>
      spawnCommand(spawner, args, workdir, container.tempDir);

    let lastResult: CommandResult = { exitCode: -1, stdout: "", stderr: "" };

    return {
      workdir,

      run: Effect.fn("CLI.run")((...args: ReadonlyArray<string>) =>
        run(["bun", "run", cliEntrypoint, ...args]).pipe(
          Effect.tap((r) =>
            Effect.sync(() => {
              lastResult = r;
            }),
          ),
        ),
      ),

      expectExitCode: Effect.fn("CLI.expectExitCode")((code: number) =>
        Effect.suspend(() =>
          lastResult.exitCode === code
            ? Effect.void
            : Effect.die(
                new Error(
                  `Expected exit code ${code}, got ${lastResult.exitCode}\nstdout: ${lastResult.stdout.slice(0, 1000)}\nstderr: ${lastResult.stderr.slice(0, 1000)}`,
                ),
              ),
        ),
      ),

      expectOutputContaining: Effect.fn("CLI.expectOutputContaining")(
        (text: string) =>
          Effect.suspend(() =>
            lastResult.stdout.includes(text)
              ? Effect.void
              : Effect.die(
                  new Error(
                    `Expected output to contain "${text}"\nGot: ${lastResult.stdout.slice(0, 1000)}`,
                  ),
                ),
          ),
      ),

      expectErrorContaining: Effect.fn("CLI.expectErrorContaining")(
        (text: string) =>
          Effect.suspend(() =>
            lastResult.stderr.includes(text)
              ? Effect.void
              : Effect.die(
                  new Error(
                    `Expected stderr to contain "${text}"\nGot: ${lastResult.stderr.slice(0, 1000)}`,
                  ),
                ),
          ),
      ),

      expectFileExists: Effect.fn("CLI.expectFileExists")(
        (relativePath: string) =>
          fs.exists(path.join(workdir, relativePath)).pipe(
            Effect.flatMap((exists) =>
              exists
                ? Effect.void
                : Effect.die(
                    new Error(`Expected file to exist: ${relativePath}`),
                  ),
            ),
            Effect.orDie,
          ),
      ),

      expectFileNotExists: Effect.fn("CLI.expectFileNotExists")(
        (relativePath: string) =>
          fs.exists(path.join(workdir, relativePath)).pipe(
            Effect.flatMap((exists) =>
              exists
                ? Effect.die(
                    new Error(`Expected file NOT to exist: ${relativePath}`),
                  )
                : Effect.void,
            ),
            Effect.orDie,
          ),
      ),

      expectFileContaining: Effect.fn("CLI.expectFileContaining")(
        (relativePath: string, pattern: string | RegExp) =>
          fs.readFileString(path.join(workdir, relativePath)).pipe(
            Effect.flatMap((content) => {
              const matches =
                typeof pattern === "string"
                  ? content.includes(pattern)
                  : pattern.test(content);

              return matches
                ? Effect.void
                : Effect.die(
                    new Error(
                      `File ${relativePath} does not match: ${pattern}`,
                    ),
                  );
            }),
            Effect.orDie,
          ),
      ),

      expectJsonFile: Effect.fn("CLI.expectJsonFile")(
        (relativePath: string, keyPath: string, value?: Schema.Json) =>
          fs.readFileString(path.join(workdir, relativePath)).pipe(
            Effect.flatMap((content) => {
              const json = JSON.parse(content);
              const keys = keyPath.split(".");
              let current: unknown = json;

              for (const key of keys) {
                if (
                  current == null ||
                  typeof current !== "object" ||
                  !Predicate.hasProperty(current, key)
                ) {
                  return Effect.die(
                    new Error(
                      `Key path "${keyPath}" not found in ${relativePath}`,
                    ),
                  );
                }

                current = current[key];
              }

              if (current === undefined) {
                return Effect.die(
                  new Error(
                    `Key path "${keyPath}" not found in ${relativePath}`,
                  ),
                );
              }

              if (value !== undefined && current !== value) {
                return Effect.die(
                  new Error(
                    `Expected ${relativePath}[${keyPath}] = ${JSON.stringify(value)}, got ${JSON.stringify(current)}`,
                  ),
                );
              }

              return Effect.void;
            }),
            Effect.orDie,
          ),
      ),

      withinProject: Effect.fn("CLI.withinProject")(
        (
          projectName: string,
          fn: (project: ProjectContext) => Effect.gen.Return<void>,
        ) => {
          const projectDir = path.join(workdir, projectName);

          const project = makeProjectContext(
            projectDir,
            fs,
            path,
            spawner,
            container.tempDir,
          );

          return Effect.gen(() => fn(project));
        },
      ),
    };
  }),
}) {
  /**
   * Full test layer – provides CLI with workspace container lifecycle.
   * Each test gets a fresh temp directory that is cleaned up on completion.
   */
  static readonly layer = Layer.effect(CLI, CLI.make).pipe(
    Layer.provide(WorkspaceContainer.layer),
    Layer.provide(NodeServices.layer),
  );
}

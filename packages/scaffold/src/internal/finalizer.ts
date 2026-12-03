import { CatalogReader } from "@repo/catalog/Catalog";
import {
  type Blueprint,
  type BlueprintAttachedModuleNode,
  BlueprintNode,
  type BlueprintTargetNode,
} from "@repo/domain/Blueprint";
import {
  catalogIssueLabel,
  CatalogIssueSubject,
  CatalogValidationError,
  type TargetDefinition,
} from "@repo/domain/Catalog";
import { FinalizeScript, type ScriptResult } from "@repo/domain/Finalize";
import {
  ContributionTokenContext,
  RepositoryPath,
  repositoryRootPath,
} from "@repo/domain/Plan";
import {
  Array as Arr,
  Context,
  Effect,
  Match,
  type PlatformError,
  type Scope,
  Equivalence,
  Option,
  Result,
  Schema,
  Stream,
} from "effect";
import { ChildProcess } from "effect/process";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import type { FinalizeConfig, FinalizeExecution } from "../Finalize";
import { packagePath } from "./packageOwnership";

/** @internal */
export const ScriptPlatform = Context.Reference<NodeJS.Platform>(
  "@repo/scaffold/ScriptPlatform",
  { defaultValue: () => process.platform },
);

/**
 * The source is part of the key, so a custom script can never stand in for an
 * official one.
 *
 * @internal
 */
const sourceField = (source: Option.Option<string>) =>
  Option.match(source, {
    onNone: () => ({}),
    onSome: (name) => ({ source: name }),
  });

// Pairs each attached module with its owning target. A validated Blueprint has
// exactly one target per module, so the pairing never needs a missing case.
const attachedModules = (blueprint: Blueprint) => {
  const targetNodes = blueprint.nodes.filter(BlueprintNode.guards.target);

  const moduleNodes = blueprint.nodes.filter(
    BlueprintNode.guards["attached-module"],
  );

  const modules = moduleNodes.flatMap((moduleNode) =>
    targetNodes
      .filter((target) => target.id === moduleNode.targetId)
      .map((targetNode) => ({ moduleNode, targetNode })),
  );

  return { targetNodes, modules };
};

const createTokenContext = (
  config: FinalizeConfig,
  target: BlueprintTargetNode,
  {
    defaultName,
    placement,
  }: Pick<TargetDefinition, "defaultName" | "placement">,
) =>
  new ContributionTokenContext({
    identity: target.identity.withDefaultName(defaultName),
    targetPath: packagePath(
      target.identity,
      defaultName,
      config.baseline?.packageOwners ?? [],
      placement,
    ),
    config: config.config,
  });

const quotePathArgument = (path: string) =>
  /^[a-zA-Z0-9_.@/-]+$/.test(path)
    ? path
    : "'" + path.replaceAll("'", "'\\''") + "'";

// cmd.exe runs `shell: true` scripts on Windows, and single quotes do not stop
// `&` or `%VAR%` there. Refuse a command that uses a value that needed quoting.
const resolveCommand = (
  context: ContributionTokenContext,
  script: { label: string; command: string },
  subject: CatalogIssueSubject,
  platform: NodeJS.Platform,
) => {
  const resolved = context.resolve(script.command, quotePathArgument);
  // `resolve` renders every name token, so mark each value that needs quoting
  // and keep the ones that survive into the command.
  const marked: Array<string> = [];

  const probe = context.resolve(script.command, (value) => {
    if (quotePathArgument(value) === value) return value;
    marked.push(value);

    return `\0${marked.length - 1}\0`;
  });

  const used = marked.filter((_, index) => probe.includes(`\0${index}\0`));

  // `targetPathJson` skips the callback; any use counts, even in an excluded branch.
  const jsonPathUsed =
    quotePathArgument(context.targetPath) !== context.targetPath &&
    script.command.includes("{{stack:targetPathJson}}");

  const unsafe = [
    {
      used: used.includes(context.config.name),
      value: context.config.name,
      token: "project name",
      fix: "rename the project",
    },
    {
      used: used.includes(context.identity.name),
      value: context.identity.name,
      token: "target name",
      fix: "rename the target",
    },
    {
      used: used.includes(context.identity.toPackageName()),
      value: context.identity.toPackageName(),
      token: "package name",
      fix: "rename the target",
    },
    {
      used: used.includes(context.targetPath) || jsonPathUsed,
      value: context.targetPath,
      token: "target path",
      fix: "move the target",
    },
  ].find((candidate) => candidate.used);

  return platform === "win32" && unsafe !== undefined
    ? Effect.fail(
        new CatalogValidationError({
          details: [
            {
              subject,
              code: "invalid-shape",
              message: `${catalogIssueLabel(subject)} Finalize script "${script.label}" substitutes the ${unsafe.token} '${unsafe.value}', which cmd.exe cannot keep literal; ${unsafe.fix} or run Stack Effect in WSL`,
            },
          ],
        }),
      )
    : Effect.succeed(resolved);
};

// The workspace root renders `{{stack:targetPath}}` as "", which is the root.
const resolveWorkdir = (
  context: ContributionTokenContext,
  workdir: string,
  subject: CatalogIssueSubject,
) => {
  const resolved = context.resolve(workdir);

  return Schema.decodeEffect(RepositoryPath)(
    resolved === "" ? "." : resolved,
  ).pipe(
    Effect.mapError(
      () =>
        new CatalogValidationError({
          details: [
            {
              subject,
              code: "invalid-shape",
              message: `${catalogIssueLabel(subject)} Finalize script workdir "${resolved}" is not a repository-relative path`,
            },
          ],
        }),
    ),
  );
};

const resolveNextSteps = (
  steps: ReadonlyArray<string> | undefined,
  context: ContributionTokenContext,
) => (steps ?? []).map((step) => context.resolve(step));

// The source is part of a script's identity, so a custom script can never
// stand in for an official one.
const SameScript = Equivalence.make<FinalizeScript>(
  (self, that) =>
    self.source === that.source &&
    self.workdir === that.workdir &&
    self.command === that.command,
);

// Finalize-phase module and target scripts run first, then config-derived
// scripts (install, lint, format), then post-finalize scripts (e.g. git init).
const orderScripts = (
  resolvedScripts: ReadonlyArray<FinalizeScript>,
  configScripts: ReadonlyArray<FinalizeScript>,
) => {
  const finalize = resolvedScripts.filter((s) => s.phase === "finalize");

  const postFinalize = resolvedScripts.filter(
    (s) => s.phase === "post-finalize",
  );

  return [...finalize, ...configScripts, ...postFinalize];
};

const buildConfigDerivedScripts = (
  config: FinalizeConfig,
): Array<FinalizeScript> => {
  const { packageManagerName: pm, lint, format } = config.config;

  const runTask = (task: string) =>
    pm === "deno" ? `deno task ${task}` : `${pm} run ${task}`;

  return [
    { when: true, label: "Install dependencies", command: `${pm} install` },
    {
      when: pm === "deno",
      label: "Prepare dependencies",
      command: "deno task --if-present prepare",
    },
    { when: !!lint, label: `Run ${lint} lint`, command: runTask("lint") },
    {
      when: !!format,
      label: `Run ${format} format`,
      command: runTask("format"),
    },
  ].flatMap(({ when, label, command }) =>
    when
      ? [
          FinalizeScript.make({
            label,
            command,
            workdir: repositoryRootPath,
            phase: "config",
            origin: "config",
          }),
        ]
      : [],
  );
};

/** @internal */
export const make = Effect.gen(function* () {
  const catalog = yield* CatalogReader;
  const spawner = yield* ChildProcessSpawner;
  const platform = yield* ScriptPlatform;

  // Targets and modules resolve scripts the same way, against the owning target.
  const resolveScripts = (
    scripts: TargetDefinition["scripts"],
    context: ContributionTokenContext,
    owner: Exclude<CatalogIssueSubject, { _tag: "document" }>,
  ) => {
    const origin = Match.valueTags(owner, {
      target: ({ kind }) => `target: ${kind}`,
      module: ({ id }) => `module: ${id}`,
    });

    const source = sourceField(catalog.getSource(owner));

    return Effect.forEach(scripts ?? [], (script) =>
      Effect.all({
        command: resolveCommand(context, script, owner, platform),
        workdir: resolveWorkdir(
          context,
          script.workdir ?? "{{stack:targetPath}}",
          owner,
        ),
      }).pipe(
        Effect.map(({ command, workdir }) =>
          FinalizeScript.make({
            label: script.label,
            command,
            workdir,
            phase: script.phase,
            origin,
            ...source,
          }),
        ),
      ),
    );
  };

  const targetScripts = Effect.fnUntraced(function* (
    config: FinalizeConfig,
    node: BlueprintTargetNode,
  ) {
    const definition = yield* catalog.getTarget(node.identity.kind);

    return yield* resolveScripts(
      definition.scripts,
      createTokenContext(config, node, definition),
      CatalogIssueSubject.cases.target.make({ kind: node.identity.kind }),
    );
  });

  const moduleScripts = Effect.fnUntraced(function* (
    config: FinalizeConfig,
    {
      moduleNode,
      targetNode,
    }: {
      moduleNode: BlueprintAttachedModuleNode;
      targetNode: BlueprintTargetNode;
    },
  ) {
    const { scripts } = yield* catalog.getModule(moduleNode.moduleId);
    const targetDefinition = yield* catalog.getTarget(targetNode.identity.kind);

    return yield* resolveScripts(
      scripts,
      createTokenContext(config, targetNode, targetDefinition),
      CatalogIssueSubject.cases.module.make({ id: moduleNode.moduleId }),
    );
  });

  const collectResolvedScripts = Effect.fnUntraced(function* (
    blueprint: Blueprint,
    config: FinalizeConfig,
  ) {
    const { targetNodes, modules } = attachedModules(blueprint);

    const fromTargets = yield* Effect.forEach(targetNodes, (node) =>
      targetScripts(config, node),
    );

    const fromModules = yield* Effect.forEach(modules, (module) =>
      moduleScripts(config, module),
    );

    return [...fromTargets.flat(), ...fromModules.flat()];
  });

  const scripts = Effect.fn("Finalizer.scripts")(function* (
    blueprint: Blueprint,
    config: FinalizeConfig,
  ) {
    const resolved = yield* collectResolvedScripts(blueprint, config);
    const configScripts = buildConfigDerivedScripts(config);

    return orderScripts(Arr.dedupeWith(resolved, SameScript), configScripts);
  });

  const executeScoped = Effect.fn("Finalizer.executeScoped")(function* (
    script: FinalizeScript,
    repositoryRoot: string,
  ): Effect.fn.Return<
    FinalizeExecution,
    PlatformError.PlatformError,
    Scope.Scope
  > {
    const workdir =
      script.workdir === "."
        ? repositoryRoot
        : `${repositoryRoot}/${script.workdir}`;

    const command = ChildProcess.make(script.command, {
      cwd: workdir,
      shell: true,
      stdout: "pipe",
      stderr: "pipe",
    });

    const handle = yield* spawner.spawn(command);

    const output = Stream.merge(handle.stdout, handle.stderr).pipe(
      Stream.decodeText(),
      Stream.splitLines,
    );

    const result = handle.exitCode.pipe(
      Effect.map((code): ScriptResult => {
        if (code === 0) {
          return Result.succeed({
            label: script.label,
            command: script.command,
          });
        }

        return Result.fail({
          label: script.label,
          command: script.command,
          error: `Process exited with code ${code}`,
        });
      }),
    );

    return { output, result };
  });

  const collectNextSteps = Effect.fn("Finalizer.collectNextSteps")(function* (
    blueprint: Blueprint,
    config: FinalizeConfig,
  ) {
    const { targetNodes, modules } = attachedModules(blueprint);

    const targetSteps = yield* Effect.forEach(targetNodes, (node) =>
      Effect.map(catalog.getTarget(node.identity.kind), (definition) =>
        resolveNextSteps(
          definition.nextSteps,
          createTokenContext(config, node, definition),
        ),
      ),
    );

    const moduleSteps = yield* Effect.forEach(
      modules,
      ({ moduleNode, targetNode }) =>
        Effect.gen(function* () {
          const definition = yield* catalog.getModule(moduleNode.moduleId);

          const targetDefinition = yield* catalog.getTarget(
            targetNode.identity.kind,
          );

          return resolveNextSteps(
            definition.nextSteps,
            createTokenContext(config, targetNode, targetDefinition),
          );
        }),
    );

    return Arr.dedupe([...targetSteps.flat(), ...moduleSteps.flat()]);
  });

  return { scripts, executeScoped, collectNextSteps };
});

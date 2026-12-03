/// <reference lib="webworker" />

import { MemoryFileSystem } from "@effect-vfs/memory";
import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import * as BrowserWorkerRunner from "@effect/platform-browser/BrowserWorkerRunner";
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  ModuleCategory,
  defaultSupportedRuntimes,
  TargetIdentity,
  TargetKind,
  type CatalogCompositionError,
  type CatalogLoadError,
  type CatalogSources,
  formatCatalogSource,
  type LoadedCatalogSource,
} from "@repo/domain/Catalog";
import { toWorkspaceToolValue } from "@repo/domain/StackConfig";
import { RecipePreviewer } from "@repo/scaffold/Apply";
import { CatalogLoader, type LoadedCatalogSet } from "@repo/scaffold/Catalog";
import {
  Effect,
  Fiber,
  Layer,
  Match,
  Option,
  Path,
  Predicate,
  Schema,
  SynchronizedRef,
} from "effect";
import { RpcServer } from "effect/rpc";
import { browserCatalogLoader } from "../browser-catalog-loader";
import {
  CatalogModule,
  causeMessages,
  makeRecipeBuilderRpcError,
  RecipeBuilderCatalog,
  RecipeBuilderRpc,
  RecipeBuilderRpcError,
} from "./domain";

type CatalogSession = {
  readonly id: number;
  /** Selected sources and official URL; a different key needs a new session. */
  readonly key: string;
  readonly load: Effect.Effect<
    LoadedCatalogSet,
    CatalogLoadError | CatalogCompositionError
  >;
};

const sessionKey = (sources: CatalogSources, officialUrl: string) =>
  JSON.stringify([officialUrl, ...sources.map(formatCatalogSource)]);

const toRpcSource = ({
  name,
  sourceUrl,
  requires,
  freshness,
  warning,
}: LoadedCatalogSource) => ({
  name,
  sourceUrl,
  requires,
  freshness,
  warning,
});

// A browser fetch that fails may be a CORS refusal or a transport failure;
// the page cannot tell which, so the message names neither as the cause.
const unreachableHint =
  " The browser could not fetch it. The host may be offline, or it may not allow requests from this site.";

const catalogFailure = (
  error: CatalogLoadError | CatalogCompositionError | CatalogSessionReplaced,
) =>
  Match.valueTags(error, {
    CatalogLoadError: (error) =>
      new RecipeBuilderRpcError({
        // loadSources names the source; the causes name the URL and why.
        message: `${error.message}${
          Predicate.isTagged(error.reason, "CatalogUnavailable") &&
          error.reason.status === undefined
            ? unreachableHint
            : ""
        }`,
        failedSource: {
          name: error.sourceName ?? error.sourceUrl,
          sourceUrl: error.sourceUrl,
        },
        causes: causeMessages(error),
      }),
    CatalogCompositionError: (error) =>
      new RecipeBuilderRpcError({
        message: error.message,
        issues: error.issues.map(({ code, message }) => ({ code, message })),
        sources: error.sources.map(toRpcSource),
      }),
    CatalogSessionReplaced: (error) =>
      makeRecipeBuilderRpcError("catalog", error),
  });

class CatalogSessionReplaced extends Schema.TaggedError<
  CatalogSessionReplaced,
  { readonly brand: unique symbol }
>()("CatalogSessionReplaced", { message: Schema.String }) {}

const replaced = () =>
  new CatalogSessionReplaced({
    message: "This catalog session was replaced. Retry the catalog request.",
  });

const RecipeBuilderRpcHandlersLive = RecipeBuilderRpc.toLayer(
  Effect.gen(function* () {
    const loader = yield* CatalogLoader;

    const sessions = yield* SynchronizedRef.make<CatalogSession | undefined>(
      undefined,
    );

    const sessionFor = (
      id: number,
      sources: CatalogSources,
      officialUrl: string,
    ) => {
      const key = sessionKey(sources, officialUrl);

      return SynchronizedRef.modifyEffect(sessions, (current) =>
        current?.id === id && current.key === key
          ? Effect.succeed([current, current] as const)
          : current !== undefined && id <= current.id
            ? Effect.fail(replaced())
            : Effect.map(
                // Script trust comes from source names inside the loader, never
                // from this worker, so no URL is treated as official here.
                // Detached so an interrupted request cannot cancel the session's
                // load for the callers that join it later.
                Effect.forkDetach(loader.loadSources({ sources, officialUrl })),
                (fiber) => {
                  const next = { id, key, load: Fiber.join(fiber) };

                  return [next, next] as const;
                },
              ),
      );
    };

    const currentSession = (id: number) =>
      Effect.gen(function* () {
        const session = yield* SynchronizedRef.get(sessions);

        if (session?.id !== id) return yield* replaced();

        return yield* session.load;
      });

    const workspace = new TargetIdentity({
      kind: TargetKind.make("workspace"),
      name: "root",
    });

    const configurationChoices = (
      catalogs: typeof CatalogReader.Service,
      category: string,
    ) =>
      catalogs
        .getModules({ category: ModuleCategory.make(category) })
        .filter(
          (module) =>
            module.supportedOn.some((selector) =>
              workspace.matches(selector),
            ) &&
            (category !== "preset" ||
              (module.visibility ?? "public") === "public"),
        )
        .map((module) => ({
          ...module,
          value:
            module.configurationValue ??
            (category === "typescript"
              ? module.id.replace(/^workspace-typescript-/u, "")
              : toWorkspaceToolValue(module.id)),
          supportedRuntimes:
            module.supportedRuntimes ?? defaultSupportedRuntimes,
        }));

    return RecipeBuilderRpc.of({
      preview: Effect.fnUntraced(
        function* ({ sessionId, ...input }) {
          const { catalog } = yield* currentSession(sessionId);

          return yield* Effect.gen(function* () {
            const previews = yield* RecipePreviewer;

            return yield* previews.preview(input);
          }).pipe(
            Effect.provide(
              RecipePreviewer.layer.pipe(
                Layer.provide(Layer.succeed(CatalogReader, catalog)),
                Layer.provide([MemoryFileSystem.layer, Path.layer]),
                Layer.provide(BrowserCrypto.layer),
              ),
            ),
          );
        },
        (effect) =>
          effect.pipe(
            Effect.mapError((error) =>
              makeRecipeBuilderRpcError("preview", error),
            ),
          ),
      ),
      catalog: Effect.fnUntraced(function* ({
        owners,
        sources,
        officialUrl,
        sessionId,
      }) {
        const session = yield* sessionFor(sessionId, sources, officialUrl).pipe(
          Effect.mapError(catalogFailure),
        );

        const loaded = yield* session.load.pipe(
          Effect.mapError(catalogFailure),
        );

        const catalogs = loaded.catalog;
        const knownKinds = new Set<string>(catalogs.getTargetKinds());

        const databases = catalogs.getModules().flatMap((module) =>
          module.projectDatabase
            ? [
                {
                  ...module.projectDatabase,
                  moduleId: module.id,
                  supportedRuntimes:
                    module.supportedRuntimes ?? defaultSupportedRuntimes,
                },
              ]
            : [],
        );

        const projection = yield* catalogs
          // Targets from a source no longer selected have nothing to project.
          .toBuilderCatalog(
            [
              ...owners,
              workspace,
              ...databases.map(({ target }) => target),
            ].filter(({ kind }) => knownKinds.has(kind)),
          )
          .pipe(
            Effect.mapError((error) =>
              makeRecipeBuilderRpcError("catalog", error),
            ),
          );

        const sourceOf = (subject: Parameters<typeof catalogs.getSource>[0]) =>
          Option.match(catalogs.getSource(subject), {
            onNone: () => ({}),
            onSome: (source) => ({ source }),
          });

        return RecipeBuilderCatalog.make({
          sources: loaded.sources.map(toRpcSource),
          targets: projection.targets.map((target) => ({
            ...target,
            ...sourceOf({ _tag: "target", kind: target.kind }),
          })),
          targetModules: projection.targetModules.map((entry) => ({
            ...entry,
            modules: entry.modules.map((module) =>
              CatalogModule.make({
                ...module,
                ...sourceOf({ _tag: "module", id: module.id }),
              }),
            ),
          })),
          configuration: {
            databases,
            git: configurationChoices(catalogs, "git"),
            typescript: configurationChoices(catalogs, "typescript"),
            monorepo: configurationChoices(catalogs, "monorepo"),
            lint: configurationChoices(catalogs, "lint"),
            format: configurationChoices(catalogs, "format"),
            test: configurationChoices(catalogs, "test"),
            devenv: configurationChoices(catalogs, "devenv"),
            presets: configurationChoices(catalogs, "preset"),
          },
        });
      }),
    });
  }),
).pipe(Layer.provide(browserCatalogLoader));

const WorkerLive = RpcServer.layer(RecipeBuilderRpc, {
  concurrency: 2,
}).pipe(
  Layer.provide(RecipeBuilderRpcHandlersLive),
  Layer.provide(RpcServer.layerProtocolWorkerRunner),
  Layer.provide(BrowserWorkerRunner.layer),
);

Effect.runFork(Layer.launch(WorkerLive));

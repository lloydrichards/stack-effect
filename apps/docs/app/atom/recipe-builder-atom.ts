import type { CatalogSources, TargetIdentity } from "@repo/domain/Catalog";
import type { RecipePreviewInput } from "@repo/domain/Recipe";
import { Cause, Effect, Option, Predicate } from "effect";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import type { RecipeBuilderRpcError } from "../workers/recipe-builder/domain";
import { RecipeBuilderClient } from "./recipe-builder-client";

export type CatalogAtomRequest = {
  readonly sessionId: number;
  readonly sources: CatalogSources;
  readonly officialUrl: string;
  readonly targetIdentityKey: string;
  readonly targets: ReadonlyArray<{
    readonly id: string;
    readonly owner: TargetIdentity;
  }>;
};

type PreviewAtomRequest = {
  readonly sessionId: number;
  readonly targetIdentityKey: string;
  readonly input: RecipePreviewInput;
};

export const catalogAtom = RecipeBuilderClient.runtime.fn(
  Effect.fnUntraced(function* (request: CatalogAtomRequest) {
    const client = yield* RecipeBuilderClient;

    const catalog = yield* client("catalog", {
      owners: request.targets.map(({ owner }) => owner),
      sources: request.sources,
      officialUrl: request.officialUrl,
      sessionId: request.sessionId,
    });

    return { request, catalog } as const;
  }),
);

export const previewAtom = RecipeBuilderClient.runtime.fn(
  Effect.fnUntraced(function* (request: PreviewAtomRequest) {
    yield* Effect.sleep("200 millis");
    const client = yield* RecipeBuilderClient;

    const preview = yield* client("preview", {
      ...request.input,
      sessionId: request.sessionId,
    });

    return { request, preview } as const;
  }),
);

/** The worker's typed failure, when the cause carries one. */
export const recipeBuilderRpcError = (
  cause: Cause.Cause<RecipeBuilderRpcError | RpcClientError>,
): RecipeBuilderRpcError | undefined =>
  Cause.findErrorOption(cause).pipe(
    Option.filter((error) =>
      Predicate.isTagged(error, "RecipeBuilderRpcError"),
    ),
    Option.getOrUndefined,
  );

export const recipeBuilderRpcErrorMessage = (
  cause: Cause.Cause<RecipeBuilderRpcError | RpcClientError>,
): string => {
  const error = recipeBuilderRpcError(cause);

  return error === undefined
    ? "The preview worker stopped unexpectedly."
    : [
        error.message,
        ...(error.causes ?? []).map((cause) => `Caused by: ${cause}`),
      ].join("\n");
};

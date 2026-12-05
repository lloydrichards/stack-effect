"use client";

import { OFFICIAL_CATALOG_SOURCE } from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { AsyncResult } from "effect/reactivity";
import { AlertCircle } from "lucide-react";
import { Link } from "react-router";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "~/components/atoms/alert";
import { Button, buttonVariants } from "~/components/atoms/button";
import {
  recipeBuilderRpcErrorMessage,
  recipeBuilderRpcError,
} from "../../atom/recipe-builder-atom";
import type { RecipeBuilderCatalogSource } from "../../workers/recipe-builder/domain";
import { BuilderWorkspace } from "./builder-workspace";
import { usesOfficialCatalog } from "./form";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
  useRecipeBuilderPreview,
  useRecipeBuilderUrl,
} from "./recipe-builder-context";
import { RecipeBuilderProvider } from "./recipe-builder-provider";
import { TargetSelectionNotice } from "./target-selection-notice";

export const RecipeBuilder = () => {
  return (
    <RecipeBuilderProvider>
      <article className="mx-auto flex w-full max-w-384 flex-col gap-5 pb-24 md:gap-6 md:pb-32">
        <BuilderHeading />

        <RecipeNotices />
        <BuilderWorkspace />
      </article>
    </RecipeBuilderProvider>
  );
};

const BuilderHeading = () => {
  const { shareSearch } = useRecipeBuilderUrl();

  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">
        Recipe builder
      </h1>
      {shareSearch !== undefined ? (
        <Link
          to={{ pathname: "/explorer", search: shareSearch }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          View in Explorer
        </Link>
      ) : (
        <Button variant="outline" size="sm" disabled>
          View in Explorer
        </Button>
      )}
    </header>
  );
};

const validatedAtFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const CatalogFailureNotice = () => {
  const form = useRecipeBuilderFormContext();
  const { catalogResult, retryCatalog } = useRecipeBuilderCatalog();
  const { setCatalogs } = useRecipeBuilderUrl();

  const catalogFailure = AsyncResult.isFailure(catalogResult)
    ? recipeBuilderRpcError(catalogResult.cause)
    : undefined;

  const cachedFailureSources = catalogFailure?.sources
    ?.filter((source) => source.freshness === "cached")
    .map((source) => source.name);

  const catalogs = useSelector(
    form.store,
    (state) => state.values.config.catalogs,
  );

  const failedLabs =
    catalogFailure?.failedSource?.name === "labs" &&
    catalogs?.some((source) => source.name === "labs") &&
    usesOfficialCatalog(catalogs);

  const missingOfficial =
    catalogs !== undefined &&
    !usesOfficialCatalog(catalogs) &&
    catalogFailure?.issues?.some((issue) => issue.code === "missing-source");

  return (
    <Alert variant="destructive" role="alert">
      <AlertCircle />
      <AlertTitle>
        {catalogFailure?.issues
          ? "Selected catalogs do not combine"
          : catalogFailure?.failedSource
            ? `Catalog ${catalogFailure.failedSource.name} unavailable`
            : "Recipe catalog unavailable"}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        {catalogFailure?.issues ? (
          <ul className="list-disc pl-5">
            {catalogFailure.issues.map((issue) => (
              <li key={`${issue.code}:${issue.message}`}>{issue.message}</li>
            ))}
          </ul>
        ) : (
          <span className="whitespace-pre-line">
            {AsyncResult.isFailure(catalogResult)
              ? recipeBuilderRpcErrorMessage(catalogResult.cause)
              : "Could not load the recipe catalog."}
          </span>
        )}
        {cachedFailureSources?.length ? (
          <p>
            Used cached catalogs for {cachedFailureSources.join(", ")}. Retry
            when the catalog sources are reachable.
          </p>
        ) : null}
      </AlertDescription>
      <AlertAction className="col-start-2 row-span-1 row-start-3 ms-0 mt-2 justify-self-start">
        {missingOfficial ? (
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setCatalogs([{ name: OFFICIAL_CATALOG_SOURCE }, ...catalogs])
            }
          >
            Add the official catalog
          </Button>
        ) : null}
        {failedLabs ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setCatalogs([
                { name: OFFICIAL_CATALOG_SOURCE },
                ...(catalogs ?? []).filter(
                  (source) =>
                    source.name !== "labs" &&
                    source.name !== OFFICIAL_CATALOG_SOURCE,
                ),
              ])
            }
          >
            Continue without Labs
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={retryCatalog}
        >
          Retry catalog
        </Button>
      </AlertAction>
    </Alert>
  );
};

const CatalogWarningNotice = ({
  source,
}: {
  source: RecipeBuilderCatalogSource;
}) => {
  const { retryCatalog } = useRecipeBuilderCatalog();
  const cached = source.freshness === "cached";

  return (
    <Alert role="status">
      <AlertCircle />
      <AlertTitle>
        {cached
          ? `Using cached catalog ${source.name}`
          : `Catalog ${source.name} could not be saved`}
      </AlertTitle>
      <AlertDescription>
        {source.sourceUrl} · Last validated{" "}
        {validatedAtFormat.format(source.warning?.lastValidatedAt)}.
        {cached
          ? " The registry is unavailable."
          : " This preview is current, but may not be available offline."}
      </AlertDescription>
      {cached ? (
        <AlertAction>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retryCatalog}
          >
            Retry catalog
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
};

const RecipeNotices = () => {
  const { catalog, catalogFailed, compatibilityNotice, undoCatalogRemoval } =
    useRecipeBuilderCatalog();

  const { previewResult } = useRecipeBuilderPreview();

  const { urlIssue, unconfirmedCatalogs, confirmCatalogs, setCatalogs } =
    useRecipeBuilderUrl();

  const awaitingConfirmation = unconfirmedCatalogs.length > 0;

  return (
    <>
      {awaitingConfirmation && urlIssue === undefined ? (
        <Alert role="alert">
          <AlertCircle />
          <AlertTitle>Load catalogs from this link?</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>
              This recipe uses catalogs from other hosts. Loading them sends a
              request from your browser to each URL.
            </span>
            <ul className="flex flex-col gap-1 font-mono text-xs">
              {unconfirmedCatalogs.map((source) => (
                <li key={source.name}>
                  {source.name} · {source.url}
                </li>
              ))}
            </ul>
            <span className="flex flex-wrap gap-3">
              <Button type="button" onClick={confirmCatalogs}>
                Load these catalogs
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatalogs(undefined)}
              >
                Start with the official catalog
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {urlIssue === undefined &&
      !awaitingConfirmation &&
      catalog === undefined &&
      !catalogFailed ? (
        <Alert role="status">
          <AlertTitle>Loading the recipe catalog</AlertTitle>
          <AlertDescription>
            Fetching current targets and modules before generating a preview.
          </AlertDescription>
        </Alert>
      ) : null}

      {catalogFailed ? <CatalogFailureNotice /> : null}

      {catalog?.sources
        .filter((source) => source.warning !== undefined)
        .map((source) => (
          <CatalogWarningNotice key={source.name} source={source} />
        ))}

      {AsyncResult.builder(previewResult)
        .onInitialOrWaiting(() => null)
        .onInterrupt(() => null)
        .onFailure((cause) => (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Preview could not be generated</AlertTitle>
            <AlertDescription className="whitespace-pre-line">
              {recipeBuilderRpcErrorMessage(cause)}
            </AlertDescription>
          </Alert>
        ))
        .orNull()}

      {compatibilityNotice ? (
        <TargetSelectionNotice
          message={compatibilityNotice}
          onUndo={undoCatalogRemoval}
        />
      ) : null}

      {urlIssue ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Shared recipe could not be restored</AlertTitle>
          <AlertDescription>{urlIssue}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
};

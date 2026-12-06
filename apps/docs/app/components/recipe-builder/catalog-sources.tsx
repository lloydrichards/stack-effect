"use client";

import {
  type CatalogSource,
  CatalogSources,
  formatCatalogSource,
  OFFICIAL_CATALOG_SOURCE,
} from "@repo/domain/Catalog";
import { useSelector } from "@tanstack/react-form";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Clock, Lock } from "lucide-react";
import { Badge } from "~/components/atoms/badge";
import { Button } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelMeta,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import { FieldDescription } from "~/components/atoms/field";
import { CatalogCard } from "~/components/molecules/catalog-card";
import { CatalogSourceForm } from "~/components/molecules/catalog-source-form";
import { recipeBuilderRpcError } from "../../atom/recipe-builder-atom";
import type { RecipeBuilderCatalogSource } from "../../workers/recipe-builder/domain";
import { officialRegistryUrl } from "../../workers/recipe-builder/registry-url";
import { usesOfficialCatalog } from "./form";
import {
  useRecipeBuilderCatalog,
  useRecipeBuilderFormContext,
  useRecipeBuilderUrl,
} from "./recipe-builder-context";

const lastValidated = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export const CatalogSourcesPanel = () => {
  const form = useRecipeBuilderFormContext();
  const { catalog, catalogResult } = useRecipeBuilderCatalog();
  const { setCatalogs, unconfirmedCatalogs } = useRecipeBuilderUrl();

  const catalogs = useSelector(
    form.store,
    (state) => state.values.config.catalogs,
  );

  const failure =
    !catalogResult.waiting && AsyncResult.isFailure(catalogResult)
      ? recipeBuilderRpcError(catalogResult.cause)
      : undefined;

  const selected = catalogs ?? [{ name: OFFICIAL_CATALOG_SOURCE }];
  const officialSelected = usesOfficialCatalog(catalogs);

  // A failed composition still reports the sources it loaded, so a missing
  // official dependency is known before the selection works.
  const requiringOfficial = (catalog?.sources ?? failure?.sources ?? [])
    .filter((source) => source.requires.includes(OFFICIAL_CATALOG_SOURCE))
    .map((source) => source.name);

  const rows: ReadonlyArray<CatalogSource> = officialSelected
    ? selected
    : [{ name: OFFICIAL_CATALOG_SOURCE }, ...selected];

  const officialUrl =
    typeof window === "undefined" ? undefined : officialRegistryUrl();

  const statusFor = (
    sourceName: string,
    loaded: RecipeBuilderCatalogSource | undefined,
    required: boolean,
  ) => {
    if (failure?.failedSource?.name === sourceName)
      return <Badge variant="destructive">Failed</Badge>;

    if (unconfirmedCatalogs.some((source) => source.name === sourceName))
      return <Badge variant="outline">Awaiting confirmation</Badge>;

    if (loaded === undefined)
      return failure === undefined && unconfirmedCatalogs.length === 0 ? (
        <Badge variant="outline">Loading</Badge>
      ) : (
        <Badge variant="outline">Not loaded</Badge>
      );

    if (loaded.freshness === "cached")
      return (
        <Badge variant="secondary">
          <Clock aria-hidden="true" />
          Cached
        </Badge>
      );

    if (loaded.warning?.kind === "persistence")
      return <Badge variant="secondary">Current · not saved</Badge>;

    return required ? (
      <Badge variant="secondary">
        <Lock aria-hidden="true" />
        Required
      </Badge>
    ) : (
      <Badge variant="secondary">Current</Badge>
    );
  };

  const addSource = (source: { name: string; url: string }) => {
    const next = Schema.decodeOption(CatalogSources)([...selected, source]);

    if (Option.isNone(next))
      return "Use a lowercase name that is not already selected, and an https URL (http only for localhost) that is not already selected.";
    setCatalogs(next.value);

    return undefined;
  };

  const removeSource = (sourceName: string) => {
    const remaining = selected.filter((source) => source.name !== sourceName);

    if (remaining.length === 0) return;
    setCatalogs(
      remaining.every((source) => source.name === OFFICIAL_CATALOG_SOURCE)
        ? undefined
        : Schema.decodeUnknownOption(CatalogSources)(remaining).pipe(
            Option.getOrUndefined,
          ),
    );
  };

  const addOfficial = () =>
    setCatalogs([{ name: OFFICIAL_CATALOG_SOURCE }, ...selected]);

  return (
    <DisclosurePanel variant="flush">
      <DisclosurePanelTrigger
        description="Choose the catalogs that supply targets and modules."
        headingLevel="h3"
        meta={
          <DisclosurePanelMeta>
            {selected.map((source) => source.name).join(", ")}
          </DisclosurePanelMeta>
        }
      >
        Catalogs
      </DisclosurePanelTrigger>
      <DisclosurePanelContent keepMounted>
        <div className="flex flex-col gap-4 p-4 md:p-5">
          <ul aria-label="Selected catalogs" className="flex flex-col gap-2">
            {rows.map((source) => {
              const official = source.name === OFFICIAL_CATALOG_SOURCE;
              const isSelected = !official || officialSelected;
              const required = official && requiringOfficial.length > 0;

              const loaded =
                catalog?.sources.find(({ name }) => name === source.name) ??
                failure?.sources?.find(({ name }) => name === source.name);

              const registryNote =
                loaded?.warning?.kind === "stale"
                  ? `Last validated ${lastValidated.format(loaded.warning.lastValidatedAt)}`
                  : undefined;

              return (
                <li key={formatCatalogSource(source)}>
                  <CatalogCard
                    name={source.name}
                    url={"url" in source ? source.url : officialUrl}
                    selected={isSelected}
                    registryNote={registryNote}
                  >
                    {isSelected ? (
                      statusFor(source.name, loaded, required)
                    ) : (
                      <Badge variant="outline">Not selected</Badge>
                    )}
                    {isSelected ? (
                      <Button
                        type="button"
                        variant="ghost-destructive"
                        size="sm"
                        disabled={required || selected.length === 1}
                        onClick={() => removeSource(source.name)}
                        aria-label={`Remove catalog ${source.name}`}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={addOfficial}
                        aria-label="Add catalog official"
                      >
                        Add
                      </Button>
                    )}
                  </CatalogCard>
                </li>
              );
            })}
          </ul>
          <CatalogSourceForm onAdd={addSource} noValidate />
          <FieldDescription>
            {requiringOfficial.length > 0
              ? `The official catalog stays selected because ${requiringOfficial.join(", ")} ${requiringOfficial.length === 1 ? "requires" : "require"} it. `
              : officialSelected
                ? "To try a standalone catalog on its own, add it and remove the official catalog. "
                : "Without Official, your selected catalogs must supply the workspace targets and tooling. "}
            The command and shared link include every selected catalog.
          </FieldDescription>
        </div>
      </DisclosurePanelContent>
    </DisclosurePanel>
  );
};

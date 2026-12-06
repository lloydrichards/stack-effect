import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  CatalogSources,
  CustomCatalogSource,
  defaultCatalogSources,
  formatCatalogSource,
  type CatalogSource,
} from "@repo/domain/Catalog";
import { Cause, type Effect, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link, useLocation } from "react-router";
import {
  catalogExplorerAtom,
  explorerSourcesAtom,
} from "~/atom/catalog-explorer-atom";
import { Button, buttonVariants } from "~/components/atoms/button";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/atoms/disclosure-panel";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/atoms/popover";
import { Toggle } from "~/components/atoms/toggle";
import { CatalogCanvas } from "~/components/catalog-graph/catalog-canvas";
import { catalogColorName } from "~/components/catalog-graph/catalog-colors";
import { CatalogSwatch } from "~/components/catalog-graph/catalog-marks";
import {
  catalogNodeId,
  catalogUrls,
  type loadExplorerGraph,
} from "~/components/catalog-graph/data";
import { debugDefaults } from "~/components/catalog-graph/debug-forces";
import { ExplorerCatalogForm } from "~/components/catalog-graph/explorer-catalog-form";
import { GraphDebugPanel } from "~/components/catalog-graph/graph-debug";
import { CatalogCard } from "~/components/molecules/catalog-card";
import { toRecipePreviewInput } from "~/components/recipe-builder/form";
import { decodeRecipeBuilderUrl } from "~/components/recipe-builder/recipe-builder-url";
import { useIsMobile } from "~/hooks/use-mobile";
import type { LayoutRequest } from "~/workers/catalog-layout.worker";
import type { CatalogLayout } from "~/workers/catalog-layout.worker";

type ExplorerGraph = Effect.Success<ReturnType<typeof loadExplorerGraph>>;

type ExplorerGraphWithLayout = ExplorerGraph & { layout: CatalogLayout };

type RegistryUrls = ReturnType<typeof catalogUrls>;

type CatalogRow = {
  source: CatalogSource;
  enabled: boolean;
  awaitingApproval?: boolean;
};

const decodeSources = Schema.decodeUnknownOption(CatalogSources);
const decodeCustom = Schema.decodeUnknownOption(CustomCatalogSource);

const catalogRows = (
  urls: RegistryUrls,
  requested: ReadonlyArray<CatalogSource>,
  useRequestedSources: boolean,
): CatalogRow[] => {
  const builtIns = decodeSources([
    ...defaultCatalogSources,
    { name: "labs", url: urls.labs },
    { name: "author", url: urls.author },
  ]);

  const builtInSources = Option.getOrElse(
    builtIns,
    () => defaultCatalogSources,
  );

  const builtInKeys = new Set(builtInSources.map(formatCatalogSource));
  const requestedKeys = new Set(requested.map(formatCatalogSource));

  const custom = requested.filter(
    (source) => !builtInKeys.has(formatCatalogSource(source)),
  );

  const builtInRows: CatalogRow[] = builtInSources
    .filter(
      (source) =>
        !custom.some(
          (item) =>
            item.name === source.name ||
            ("url" in item && "url" in source && item.url === source.url),
        ),
    )
    .map((source) => ({
      source,
      enabled: useRequestedSources
        ? requestedKeys.has(formatCatalogSource(source))
        : source.name !== "author",
    }));

  return [
    ...builtInRows,
    ...custom.map((source) => ({
      source,
      enabled: false,
      awaitingApproval: true,
    })),
  ];
};

const initialExplorer = (urls: RegistryUrls, search: string) => {
  const params = new URLSearchParams(search);
  const decoded = decodeRecipeBuilderUrl(params);

  const requested =
    decoded.initialValues.config.catalogs ?? defaultCatalogSources;

  const hasRecipe = params.has("name") || params.has("target");
  const valid = decoded.issue === undefined;
  const recipe = toRecipePreviewInput(decoded.initialValues).recipe;

  const selection =
    valid && hasRecipe
      ? new Set([
          ...recipe.targets.flatMap(({ target, modules }) => [
            catalogNodeId("target", target.kind),
            ...modules.map((module) => catalogNodeId("module", module)),
          ]),
          ...(recipe.bindings ?? []).map(({ target }) =>
            catalogNodeId("target", target.kind),
          ),
        ])
      : undefined;

  return {
    rows: catalogRows(
      urls,
      requested,
      valid && (hasRecipe || params.has("catalog")),
    ),
    selection,
    builderSearch: valid && hasRecipe ? search : undefined,
    issue: decoded.issue,
  };
};

const toggleSource = (
  rows: CatalogRow[],
  source: CatalogRow,
  enabled: boolean,
  loaded: ExplorerGraph["sources"],
): CatalogRow[] => {
  const name = source.source.name;

  const dependents = new Set(
    loaded
      .filter(({ requires }) =>
        requires.some((dependency) => dependency === name),
      )
      .map(({ name }) => name),
  );

  return rows.map((row) => {
    if (row === source) return { ...row, enabled, awaitingApproval: false };

    if (!enabled && dependents.has(row.source.name))
      return { ...row, enabled: false };

    return row;
  });
};

const catalogTitles = new Map([
  ["official", "Official"],
  ["labs", "Labs"],
  ["author", "Author"],
]);

const catalogTitle = (name: string) => catalogTitles.get(name) ?? name;

const ReviewCatalogSource = ({
  name,
  url,
  enable,
  checkbox,
}: {
  name: string;
  url: string;
  enable: () => void;
  checkbox: RefObject<HTMLElement | null>;
}) => (
  <Popover>
    <PopoverTrigger
      aria-label={`Review source for ${name}`}
      render={<Button variant="outline" size="sm" className="max-w-full" />}
    >
      <span className="whitespace-normal">Review source</span>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      finalFocus={() =>
        checkbox.current?.getAttribute("aria-disabled") === "true"
          ? true
          : checkbox.current
      }
    >
      <PopoverHeader>
        <PopoverTitle className="wrap-anywhere">{name} registry</PopoverTitle>
        <PopoverDescription>
          Enabling this catalog sends a request to the registry URL.
        </PopoverDescription>
      </PopoverHeader>
      <p className="wrap-anywhere font-mono text-xs">{url}</p>
      <Button size="sm" onClick={enable}>
        Enable catalog
      </Button>
    </PopoverContent>
  </Popover>
);

const CatalogChoice = ({
  row,
  index,
  officialUrl,
  highlighted,
  toggle,
  highlight,
}: {
  row: CatalogRow;
  index: number;
  officialUrl: string;
  highlighted: boolean;
  toggle: (enabled: boolean) => void;
  highlight: () => void;
}) => {
  const name = catalogTitle(row.source.name);
  const url = "url" in row.source ? row.source.url : officialUrl;
  const checkbox = useRef<HTMLElement>(null);

  return (
    <CatalogCard
      name={name}
      url={row.awaitingApproval ? undefined : url}
      selection={{
        checked: row.enabled,
        disabled: row.awaitingApproval,
        onCheckedChange: toggle,
        ref: checkbox,
      }}
    >
      {row.awaitingApproval ? (
        <ReviewCatalogSource
          name={name}
          url={url}
          checkbox={checkbox}
          enable={() => toggle(true)}
        />
      ) : (
        <Toggle
          variant="outline"
          size="icon-sm"
          className="shrink-0"
          aria-label={`Highlight ${name}`}
          aria-description={catalogColorName(index)}
          title={`${name} · ${catalogColorName(index)}`}
          pressed={highlighted}
          disabled={!row.enabled}
          onPressedChange={highlight}
        >
          <CatalogSwatch index={index} outlined={highlighted} />
        </Toggle>
      )}
    </CatalogCard>
  );
};

const CatalogControls = ({
  rows,
  setRows,
  officialUrl,
  graph,
  loadedSources,
  highlighted,
  highlight,
}: {
  rows: CatalogRow[];
  setRows: (rows: CatalogRow[]) => void;
  officialUrl: string;
  graph: ExplorerGraph | undefined;
  loadedSources: ExplorerGraph["sources"];
  highlighted: string | undefined;
  highlight: (name: string) => void;
}) => {
  const add = (source: { name: string; url: string }) => {
    const custom = decodeCustom(source);

    if (Option.isNone(custom))
      return "Enter a lowercase catalog name and a valid registry URL.";

    const sources = decodeSources([
      ...rows.map(({ source }) => source),
      custom.value,
    ]);

    if (Option.isNone(sources))
      return "A catalog with this name or URL is already listed.";
    setRows([...rows, { source: custom.value, enabled: true }]);

    return undefined;
  };

  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2">
      <legend className="mb-1 w-full">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="text-sm font-semibold">Catalogs</span>
          <span className="font-mono text-xs text-muted-foreground">
            {graph && (
              <>
                {
                  graph.catalog.nodes.filter(({ kind }) => kind === "target")
                    .length
                }{" "}
                targets ·{" "}
                {
                  graph.catalog.nodes.filter(({ kind }) => kind === "module")
                    .length
                }{" "}
                modules
              </>
            )}
          </span>
        </span>
      </legend>
      {rows.some(({ awaitingApproval }) => awaitingApproval) && (
        <p role="status" className="text-xs text-muted-foreground">
          Review the custom sources from this link before enabling them.
        </p>
      )}
      {rows.map((row, index) => (
        <CatalogChoice
          key={row.source.name}
          row={row}
          index={index}
          officialUrl={officialUrl}
          highlighted={highlighted === row.source.name}
          toggle={(enabled) =>
            setRows(toggleSource(rows, row, enabled, loadedSources))
          }
          highlight={() => highlight(row.source.name)}
        />
      ))}
      <ExplorerCatalogForm onAdd={add} />
    </fieldset>
  );
};

const useCatalogHighlight = (rows: CatalogRow[]) => {
  const [highlighted, setHighlighted] = useState<string>();

  const active = rows.some(
    (row) => row.enabled && row.source.name === highlighted,
  )
    ? highlighted
    : undefined;

  return {
    active,
    clear: () => setHighlighted(undefined),
    toggle: (name: string) =>
      setHighlighted((previous) => (previous === name ? undefined : name)),
  };
};

const catalogDependencies = (
  sourceResponse: AsyncResult.AsyncResult<
    ExplorerGraph | undefined,
    Effect.Error<ReturnType<typeof loadExplorerGraph>>
  >,
) => {
  const failure =
    !sourceResponse.waiting && AsyncResult.isFailure(sourceResponse)
      ? Option.getOrUndefined(Cause.findErrorOption(sourceResponse.cause))
      : undefined;

  const compositionError = Predicate.isTagged(
    failure,
    "CatalogCompositionError",
  )
    ? failure
    : undefined;

  const blockedSources = compositionError?.issues.some(
    ({ code }) => code === "missing-source",
  )
    ? compositionError.sources
    : undefined;

  return {
    loadedSources: AsyncResult.isSuccess(sourceResponse)
      ? sourceResponse.value?.sources
      : compositionError?.sources,
    blockedSources,
  };
};

const useExplorerCatalog = (
  rows: CatalogRow[],
  officialUrl: string,
  debug: LayoutRequest["debug"],
) => {
  const names = useMemo(() => rows.map(({ source }) => source.name), [rows]);

  const sources = useMemo(
    () =>
      Option.getOrUndefined(
        decodeSources(
          rows.flatMap(({ enabled, source }) => (enabled ? [source] : [])),
        ),
      ),
    [rows],
  );

  const sourceRequest = useMemo(
    () => explorerSourcesAtom(sources, officialUrl),
    [sources, officialUrl],
  );

  const request = useMemo(
    () => catalogExplorerAtom(sourceRequest, names, debug),
    [sourceRequest, names, debug],
  );

  const response = useAtomValue(request);
  const sourceResponse = useAtomValue(sourceRequest);
  const dependencies = catalogDependencies(sourceResponse);
  const retrySource = useAtomRefresh(sourceRequest);
  const retryLayout = useAtomRefresh(request);

  const retry = AsyncResult.isFailure(sourceResponse)
    ? retrySource
    : retryLayout;

  const [previous, setPrevious] = useState<ExplorerGraphWithLayout>();
  const latest = AsyncResult.isSuccess(response) ? response.value : undefined;

  const graph = sources
    ? (latest ?? (response.waiting ? previous : undefined))
    : undefined;

  if (graph !== previous) setPrevious(graph);

  return {
    graph,
    loadedSources: dependencies.loadedSources ?? graph?.sources ?? [],
    blockedSources: dependencies.blockedSources,
    names,
    response,
    retry,
    selected: sources !== undefined,
  };
};

const catalogFailureMessage = (
  response: ReturnType<typeof useExplorerCatalog>["response"],
) => {
  if (!AsyncResult.isFailure(response) || response.waiting) return undefined;
  const failure = Option.getOrUndefined(Cause.findErrorOption(response.cause));

  if (Predicate.isTagged(failure, "CatalogCompositionError"))
    return failure.issues.map(({ message }) => message).join(" ");

  return failure?.message ?? "Could not load the catalog graph.";
};

const ExplorerNotices = ({
  issue,
  catalog,
}: {
  issue: string | undefined;
  catalog: ReturnType<typeof useExplorerCatalog>;
}) => {
  const { response, retry, selected, graph } = catalog;
  const failure = catalogFailureMessage(response);
  const pending = selected && response.waiting;

  const warnings = graph?.sources.flatMap(({ name, warning }) =>
    warning ? [`${name} · ${warning.message}`] : [],
  );

  return (
    <div className={noticesClassName}>
      {issue && <p role="alert">{issue}</p>}
      {failure !== undefined && (
        <div role="alert" className="flex items-center gap-3">
          <span>{failure}</span>
          <Button size="sm" variant="outline" onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      <ExplorerStatus selected={selected} pending={pending} />
      {warnings?.map((warning) => (
        <p key={warning} role="status">
          {warning}
        </p>
      ))}
    </div>
  );
};

const Explorer = ({
  urls,
  search,
  debug,
}: {
  urls: RegistryUrls;
  search: string;
  debug: boolean;
}) => {
  const isMobile = useIsMobile();
  const catalogTrigger = useRef<HTMLButtonElement>(null);
  const [catalogOpen, setCatalogOpen] = useState<boolean>();
  const [initial] = useState(() => initialExplorer(urls, search));
  const [rows, setRows] = useState(initial.rows);
  const highlight = useCatalogHighlight(rows);
  const [options, setOptions] = useState(debugDefaults);
  const [workerDebug, setWorkerDebug] = useState<LayoutRequest["debug"]>();

  const {
    alphaDecay,
    velocityDecay,
    layoutTicks,
    layoutAnchor,
    layoutCollision,
    hubRepulsion,
    hubRange,
  } = options.settings;

  useEffect(() => {
    if (!debug) {
      setWorkerDebug(undefined);

      return;
    }

    const timer = window.setTimeout(
      () =>
        setWorkerDebug({
          settings: {
            ...debugDefaults.settings,
            alphaDecay,
            velocityDecay,
            layoutTicks,
            layoutAnchor,
            layoutCollision,
            hubRepulsion,
            hubRange,
          },
          vectors: options.vectors,
        }),
      120,
    );

    return () => window.clearTimeout(timer);
  }, [
    debug,
    alphaDecay,
    velocityDecay,
    layoutTicks,
    layoutAnchor,
    layoutCollision,
    hubRepulsion,
    hubRange,
    options.vectors,
  ]);

  const catalog = useExplorerCatalog(
    rows,
    urls.official,
    debug ? workerDebug : undefined,
  );

  const { graph, names, blockedSources } = catalog;
  useEffect(() => {
    if (!blockedSources) return;

    const required = new Set<string>(
      blockedSources.flatMap(({ requires }) => requires),
    );

    setRows((current) => {
      const next = current.map((row) =>
        !row.enabled && !row.awaitingApproval && required.has(row.source.name)
          ? { ...row, enabled: true }
          : row,
      );

      return next.some((row, index) => row !== current[index]) ? next : current;
    });
  }, [blockedSources]);

  return (
    <article
      className={boardClassName}
      data-builder-link={initial.builderSearch !== undefined}
    >
      {initial.builderSearch !== undefined && (
        <Link
          to={{ pathname: "/builder", search: initial.builderSearch }}
          className={buttonVariants({
            variant: "outline",
            size: "sm",
            className:
              "absolute top-4.5 right-4.5 z-10 bg-card @max-[50rem]:top-2.25 @max-[50rem]:right-2.25",
          })}
        >
          Back to Builder
        </Link>
      )}
      {debug && <GraphDebugPanel options={options} change={setOptions} />}
      <CatalogCanvas
        debug={debug ? options : undefined}
        catalogTrigger={catalogTrigger}
        initialSelection={initial.selection}
        layout={graph?.layout}
        sources={names}
        highlightedCatalog={highlight.active}
        clearCatalog={highlight.clear}
        controls={
          <DisclosurePanel
            open={
              catalogOpen ??
              (!isMobile ||
                initial.rows.some(({ awaitingApproval }) => awaitingApproval))
            }
            onOpenChange={setCatalogOpen}
          >
            <DisclosurePanelTrigger ref={catalogTrigger} headingLevel="h1">
              Explorer
            </DisclosurePanelTrigger>
            <DisclosurePanelContent keepMounted>
              <div className="p-3 text-sm sm:p-4 dark:bg-background">
                <CatalogControls
                  rows={rows}
                  setRows={setRows}
                  officialUrl={urls.official}
                  graph={graph}
                  loadedSources={catalog.loadedSources}
                  highlighted={highlight.active}
                  highlight={highlight.toggle}
                />
              </div>
            </DisclosurePanelContent>
          </DisclosurePanel>
        }
      />
      <ExplorerNotices issue={initial.issue} catalog={catalog} />
    </article>
  );
};

const ExplorerStatus = ({
  selected,
  pending,
}: {
  selected: boolean;
  pending: boolean;
}) => {
  if (!selected) return <p role="status">Select a catalog to see its graph.</p>;

  return pending ? <p role="status">Loading catalog graph…</p> : null;
};

// The board is the size container the graph's units and @max-* queries measure.
const boardClassName =
  "group/board relative isolate block h-full max-w-none overflow-hidden bg-canvas-field @container-size";

const noticesClassName =
  "absolute right-4.5 bottom-18 z-1 max-w-[min(35rem,calc(100%-2.25rem))] empty:hidden *:rounded-lg *:border *:bg-card *:px-3.5 *:py-2.75 [&_[role=status]]:text-sm";

export const meta = () => [{ title: "Explorer | Stack Effect" }];

export default function CatalogExplorerRoute() {
  const { hash, search } = useLocation();
  const [urls, setUrls] = useState<RegistryUrls>();
  useEffect(() => setUrls(catalogUrls(window.location.origin)), []);

  return urls ? (
    <Explorer
      key={search}
      urls={urls}
      search={search}
      debug={hash === "#debug"}
    />
  ) : (
    <article className={boardClassName}>
      <div className={noticesClassName}>
        <ExplorerStatus selected pending />
      </div>
    </article>
  );
}

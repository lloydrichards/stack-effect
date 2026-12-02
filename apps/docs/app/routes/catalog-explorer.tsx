import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  CatalogSources,
  CustomCatalogSource,
  defaultCatalogSources,
  formatCatalogSource,
  type CatalogSource,
} from "@repo/domain/Catalog";
import { Cause, Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation } from "react-router";
import {
  catalogExplorerAtom,
  explorerSourcesAtom,
} from "~/atom/catalog-explorer-atom";
import { CatalogCanvas } from "~/components/catalog-graph/catalog-canvas";
import {
  catalogColorName,
  CatalogSwatch,
} from "~/components/catalog-graph/catalog-marks";
import {
  catalogNodeId,
  catalogUrls,
  loadExplorerGraph,
} from "~/components/catalog-graph/data";
import {
  debugDefaults,
  GraphDebugPanel,
} from "~/components/catalog-graph/graph-debug";
import { toRecipePreviewInput } from "~/components/recipe-builder/form";
import { decodeRecipeBuilderUrl } from "~/components/recipe-builder/recipe-builder-url";
import { Button, buttonVariants } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  DisclosurePanel,
  DisclosurePanelContent,
  DisclosurePanelTrigger,
} from "~/components/ui/disclosure-panel";
import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Toggle } from "~/components/ui/toggle";
import { useIsMobile } from "~/hooks/use-mobile";
import type { LayoutRequest } from "~/workers/catalog-layout.worker";
import type { CatalogLayout } from "~/workers/catalog-layout.worker";

type ExplorerGraph = Effect.Success<ReturnType<typeof loadExplorerGraph>>;
type ExplorerGraphWithLayout = ExplorerGraph & { layout: CatalogLayout };
type RegistryUrls = ReturnType<typeof catalogUrls>;
type CatalogRow = {
  source: CatalogSource;
  enabled: boolean;
  builtIn?: boolean;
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
      builtIn: true,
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

const AddCatalog = ({
  add,
}: {
  add: (input: FormData) => string | undefined;
}) => {
  const formId = useId();
  const [error, setError] = useState<string>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const issue = add(new FormData(form));
    setError(issue);
    if (!issue) form.reset();
  };
  return (
    <details className="text-sm">
      <summary className="cursor-pointer rounded-sm py-1 font-medium focus-visible:outline-ring">
        Add catalog by URL
      </summary>
      <form className="mt-1 grid gap-1 sm:mt-2 sm:gap-2" onSubmit={submit}>
        <Field className="gap-1 sm:gap-2">
          <FieldLabel htmlFor={`${formId}-name`}>Catalog name</FieldLabel>
          <Input
            id={`${formId}-name`}
            name="name"
            placeholder="my-catalog"
            required
          />
        </Field>
        <Field className="gap-1 sm:gap-2">
          <FieldLabel htmlFor={`${formId}-url`}>Registry JSON URL</FieldLabel>
          <Input
            id={`${formId}-url`}
            name="url"
            type="url"
            placeholder="https://…"
            required
          />
        </Field>
        <Button variant="outline" size="sm" type="submit">
          Add catalog
        </Button>
        {error && <FieldError>{error}</FieldError>}
      </form>
    </details>
  );
};

const catalogTitles = new Map([
  ["official", "Official"],
  ["labs", "Labs"],
  ["author", "Author"],
]);

const catalogTitle = (name: string) => catalogTitles.get(name) ?? name;

const CatalogChoice = ({
  row,
  index,
  checked,
  highlighted,
  toggle,
  highlight,
}: {
  row: CatalogRow;
  index: number;
  checked: boolean;
  highlighted: boolean;
  toggle: (enabled: boolean) => void;
  highlight: () => void;
}) => {
  const title = catalogTitle(row.source.name);
  const id = useId();
  const custom = "url" in row.source && !row.builtIn;
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={toggle}
          aria-describedby={custom ? `${id}-registry` : undefined}
        />
        <div className="min-w-0">
          <Label htmlFor={id} className="wrap-anywhere">
            {title}
          </Label>
          {custom && (
            <p
              id={`${id}-registry`}
              className="wrap-anywhere text-xs text-muted-foreground"
            >
              Custom registry · {row.source.url}
            </p>
          )}
        </div>
      </div>
      <Toggle
        variant="outline"
        size="icon-sm"
        className="shrink-0"
        aria-label={`Highlight ${title}`}
        aria-description={catalogColorName(index)}
        title={`${title} · ${catalogColorName(index)}`}
        pressed={highlighted}
        disabled={!checked}
        onPressedChange={highlight}
      >
        <CatalogSwatch index={index} outlined={highlighted} />
      </Toggle>
    </div>
  );
};

const CatalogControls = ({
  rows,
  setRows,
  graph,
  loadedSources,
  highlighted,
  highlight,
}: {
  rows: CatalogRow[];
  setRows: (rows: CatalogRow[]) => void;
  graph: ExplorerGraph | undefined;
  loadedSources: ExplorerGraph["sources"];
  highlighted: string | undefined;
  highlight: (name: string) => void;
}) => {
  const add = (input: FormData) => {
    const custom = decodeCustom({
      name: String(input.get("name") ?? "").trim(),
      url: String(input.get("url") ?? "").trim(),
    });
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
    <fieldset className="grid min-w-0 gap-1 sm:gap-2">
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
          Enable the custom catalogs from this link to see their nodes.
        </p>
      )}
      {rows.map((row, index) => (
        <CatalogChoice
          key={row.source.name}
          row={row}
          index={index}
          checked={row.enabled}
          highlighted={highlighted === row.source.name}
          toggle={(enabled) =>
            setRows(toggleSource(rows, row, enabled, loadedSources))
          }
          highlight={() => highlight(row.source.name)}
        />
      ))}
      <AddCatalog add={add} />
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
  const compositionError =
    failure && "_tag" in failure && failure._tag === "CatalogCompositionError"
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
          rows.filter(({ enabled }) => enabled).map(({ source }) => source),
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
  if (
    failure &&
    "_tag" in failure &&
    failure._tag === "CatalogCompositionError"
  )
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
              <div className="p-3 text-sm sm:p-4">
                <CatalogControls
                  rows={rows}
                  setRows={setRows}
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

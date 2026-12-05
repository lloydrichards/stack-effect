// Browser interaction callbacks use the async APIs exposed by Vitest Browser Mode.
// @effect-diagnostics asyncFunction:off
import { RegistryProvider } from "@effect/atom-react";
import { assert, beforeEach, expect, test, vi } from "@effect/vitest";
import { Blueprint, BlueprintNode } from "@repo/domain/Blueprint";
import { CustomCatalogSource, type CatalogSources } from "@repo/domain/Catalog";
import type { RecipePreview, RecipePreviewInput } from "@repo/domain/Recipe";
import { Effect, Layer, Schema } from "effect";
import { RpcTest } from "effect/rpc";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { RecipeBuilderClient } from "../../../app/atom/recipe-builder-client";
import { RepositoryWorkspace } from "../../../app/components/organisms/repository-workspace";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import {
  RecipeBuilderRpc,
  RecipeBuilderRpcError,
  type RecipeBuilderCatalog,
} from "../../../app/workers/recipe-builder/domain";
import { recipeCatalogFixture } from "./recipe-fixtures";
import appStyles from "../../../app/app.css?inline";

type WorkerCalls = {
  reconcileModules: boolean;
  failCatalogOnce: boolean;
  catalogFailure: RecipeBuilderRpcError | undefined;
  catalogWarning: "stale" | "persistence" | undefined;
  officialCatalogUrl: string | undefined;
  requiresOfficial: Array<string>;
  deferIdentityCatalog: boolean;
  catalogRequests: Array<{ sources: CatalogSources }>;
  pendingIdentityCatalogs: Array<{
    interrupted: boolean;
    complete: () => void;
  }>;
  deferPreviews: boolean;
  pendingPreviews: Array<{ complete: () => void }>;
};

const workerCalls: WorkerCalls = {
  reconcileModules: false,
  failCatalogOnce: false,
  catalogFailure: undefined,
  catalogWarning: undefined,
  officialCatalogUrl: undefined,
  requiresOfficial: [],
  deferIdentityCatalog: false,
  catalogRequests: [],
  pendingIdentityCatalogs: [],
  deferPreviews: false,
  pendingPreviews: [],
};

const previewFor = (input: RecipePreviewInput): RecipePreview => {
  const targets = input.recipe.targets.map(({ target, modules }) => ({
    identity: target,
    modules: modules.map((id) => ({ id })),
  }));

  const requiredServer = targets.find(({ modules }) =>
    modules.some(({ id }) => id === "server-http-api"),
  );

  const domain = recipeCatalogFixture.targetModules.find(
    ({ owner }) => owner.kind === "package" && owner.name === "domain",
  );

  const resolvedTargets =
    requiredServer && domain
      ? [...targets, { identity: domain.owner, modules: [] }]
      : targets;

  const blueprintTargets = resolvedTargets.map(({ identity }) =>
    BlueprintNode.cases.target.make({ id: identity.toKey(), identity }),
  );

  return {
    command: `bunx stack-effect create ${input.config.name}`,
    selection: { targets },
    blueprint: new Blueprint({ nodes: blueprintTargets, edges: [] }),
    files: [
      {
        path: "stack.effect.json",
        status: "created",
        contents: `${JSON.stringify(input.config, null, 2)}\n`,
      },
    ],
  };
};

const sourcesFor = (sources: CatalogSources): RecipeBuilderCatalog["sources"] =>
  sources.map((source) => {
    const sourceUrl =
      "url" in source
        ? source.url
        : (workerCalls.officialCatalogUrl ??
          "https://docs.example.test/registry/v1/catalog.json");

    const warning =
      source.name === "official" ? workerCalls.catalogWarning : undefined;

    return {
      name: source.name,
      sourceUrl,
      requires: workerCalls.requiresOfficial.includes(source.name)
        ? ["official"]
        : [],
      freshness: warning === "stale" ? "cached" : "current",
      // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Mirror the worker response with no warning key for current catalog data.
      ...(warning === undefined
        ? {}
        : {
            warning: {
              kind: warning,
              sourceUrl,
              lastValidatedAt: 1_700_000_000_000,
              message: "Catalog cache notice",
            },
          }),
    };
  });

const recipeBuilderTestHandlers = RecipeBuilderRpc.toLayer({
  catalog: (request) =>
    Effect.suspend(() => {
      workerCalls.catalogRequests.push(request);

      if (workerCalls.catalogFailure !== undefined)
        return Effect.fail(workerCalls.catalogFailure);

      if (workerCalls.failCatalogOnce) {
        workerCalls.failCatalogOnce = false;

        return Effect.fail(
          new RecipeBuilderRpcError({ message: "Catalog enrichment failed." }),
        );
      }

      const requestedOwners = new Set(
        request.owners.map((owner) => owner.toKey()),
      );

      const requestedTargetModules = request.owners.map((owner) => ({
        owner,
        modules:
          recipeCatalogFixture.targetModules.find(
            (entry) => entry.owner.toKey() === owner.toKey(),
          )?.modules ??
          recipeCatalogFixture.targetModules.find(
            (entry) => entry.owner.kind === owner.kind,
          )?.modules ??
          [],
      }));

      const catalog: RecipeBuilderCatalog = {
        ...recipeCatalogFixture,
        sources: sourcesFor(request.sources),
        configuration: request.sources.some(({ name }) => name === "official")
          ? recipeCatalogFixture.configuration
          : {
              databases: [],
              git: [],
              typescript: [],
              presets: [],
              monorepo: [],
              lint: [],
              format: [],
              test: [],
              devenv: [],
            },
        targetModules: workerCalls.reconcileModules
          ? request.owners.map((owner) => ({
              owner,
              modules:
                owner.kind === "client-react"
                  ? [recipeCatalogFixture.targetModules[0]?.modules[0]].filter(
                      (module) => module !== undefined,
                    )
                  : (recipeCatalogFixture.targetModules.find(
                      (entry) => entry.owner.kind === owner.kind,
                    )?.modules ?? []),
            }))
          : [
              ...requestedTargetModules,
              ...recipeCatalogFixture.targetModules.filter(
                (entry) => !requestedOwners.has(entry.owner.toKey()),
              ),
            ],
      };

      if (!workerCalls.deferIdentityCatalog) return Effect.succeed(catalog);

      return Effect.callback<RecipeBuilderCatalog>((resume) => {
        const pending = {
          interrupted: false,
          complete: () => resume(Effect.succeed(catalog)),
        };

        workerCalls.pendingIdentityCatalogs.push(pending);

        return Effect.sync(() => {
          pending.interrupted = true;
        });
      });
    }),
  preview: (request) =>
    Effect.suspend(() => {
      if (!workerCalls.deferPreviews) {
        return Effect.succeed(previewFor(request));
      }

      return Effect.callback<RecipePreview>((resume) => {
        const pending = {
          complete: () => resume(Effect.succeed(previewFor(request))),
        };

        workerCalls.pendingPreviews.push(pending);

        return Effect.void;
      });
    }),
});

const recipeBuilderTestClient: Layer.Layer<RecipeBuilderClient> = Layer.effect(
  RecipeBuilderClient,
  RpcTest.makeClient(RecipeBuilderRpc, { flatten: true }),
).pipe(Layer.provide(recipeBuilderTestHandlers));

beforeEach(() => {
  workerCalls.reconcileModules = false;
  workerCalls.failCatalogOnce = false;
  workerCalls.catalogFailure = undefined;
  workerCalls.catalogWarning = undefined;
  workerCalls.officialCatalogUrl = undefined;
  workerCalls.requiresOfficial = [];
  workerCalls.deferIdentityCatalog = false;
  workerCalls.catalogRequests = [];
  workerCalls.pendingIdentityCatalogs = [];
  workerCalls.deferPreviews = false;
  workerCalls.pendingPreviews = [];
});

const renderRecipeBuilder = (initialEntry = "/builder", styles?: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      {styles && <style>{styles}</style>}
      <RegistryProvider
        initialValues={[
          [RecipeBuilderClient.runtime.layer, recipeBuilderTestClient],
        ]}
      >
        <RecipeBuilder />
      </RegistryProvider>
      <RecipeBuilderLocationProbe />
    </MemoryRouter>,
  );

const extUrl = "https://ext.example.test/registry/v1/catalog.json";

/** A shared link naming the official catalog and a custom `ext` catalog. */
const sharedExtLink = `/builder?name=ext-app&catalog=official&catalog=${encodeURIComponent(`ext=${extUrl}`)}`;

/** A shared link naming only the custom `ext` catalog. */
const customOnlyLink = `/builder?name=ext-app&catalog=${encodeURIComponent(`ext=${extUrl}`)}`;

const sharedCatalogParams = () =>
  new URLSearchParams(
    page.getByLabelText("Recipe URL search").element().textContent ?? "",
  ).getAll("catalog");

const currentCatalogCount = () =>
  page
    .getByRole("list", { name: "Selected catalogs" })
    .getByText("Current", { exact: true })
    .elements().length;

const lastRequestedSources = () =>
  workerCalls.catalogRequests.at(-1)?.sources.map((source) => source.name);

const RecipeBuilderLocationProbe = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <>
      <button
        type="button"
        onClick={() => void navigate("/builder?name=shared-recipe")}
      >
        Load shared recipe
      </button>
      <button type="button" onClick={() => void navigate("/builder")}>
        Clear shared recipe
      </button>
      <output aria-label="Recipe URL search">{location.search}</output>
    </>
  );
};

const targetsStep = () =>
  page.getByRole("button", { name: /Targets & files/u }).click();

const setupStep = () =>
  page.getByRole("button", { name: /Project setup/u }).click();

const selectTargetOption = (name: string) =>
  page
    .getByRole("list", { name: "Target types" })
    .getByText(name, { exact: true })
    .click();

const chooseTarget = async (name: string) => {
  await selectTargetOption(name);
  await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
};

const openReactTarget = async () => {
  await targetsStep();
  await chooseTarget("React Client");
  await page
    .getByRole("button", { name: "Configure modules for web, client-react" })
    .click();
};

test("previews a name before adding a target and keeps the recipe unchanged on cancel", async () => {
  await renderRecipeBuilder();
  await targetsStep();
  await chooseTarget("Server");
  await page.getByRole("button", { name: "Add another target" }).click();

  const search = page.getByRole("searchbox", { name: "Search targets" });

  const name = page.getByRole("textbox", { name: "Target name (optional)" });

  const card = page
    .getByRole("list", { name: "Target types" })
    .getByRole("button", { name: /React Client/u });

  const add = page.getByRole("button", {
    name: "Add React Client",
    exact: true,
  });

  const commandDock = page.getByRole("complementary", { name: "CLI command" });
  const copy = commandDock.getByRole("button", { name: "Copy command" });

  const currentRecipe = commandDock.getByText(
    "Current recipe. Add the target to update the command and files.",
  );

  const selection = () =>
    new URLSearchParams(
      page.getByLabelText("Recipe URL search").element().textContent ?? "",
    ).getAll("target");

  await search.fill("frontend");
  await card.click();
  await expect.element(copy).toBeEnabled();
  await expect.element(currentRecipe).toBeVisible();
  await name.fill("server-api");
  await expect
    .element(
      page.getByText("This name conflicts with the target at apps/server-api."),
    )
    .toBeVisible();
  await expect.element(add).toBeDisabled();

  await name.fill("team/web");
  await expect
    .element(page.getByText("apps/team/web", { exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect.element(currentRecipe).not.toBeInTheDocument();
  await expect.element(search).toHaveValue("frontend");
  await expect.element(card).toHaveFocus();
  assert.equal(
    selection().some((target) => target.startsWith("client-react/")),
    false,
  );

  await card.click();
  await expect.element(name).toHaveValue("");
  await name.fill("team/web");
  await add.click();
  await expect.element(copy).toBeEnabled();
  await expect.element(currentRecipe).not.toBeInTheDocument();
  await expect
    .poll(selection)
    .toContain("client-react/team/web:config-typescript-vite");
  await expect
    .element(page.getByText("apps/team/web", { exact: true }))
    .toBeVisible();
});

test("opens a new recipe with the official and same-site Labs catalogs", async () => {
  await renderRecipeBuilder();
  await expect.poll(lastRequestedSources).toEqual(["official", "labs"]);
  assert.deepStrictEqual(
    workerCalls.catalogRequests.at(-1)?.sources[1],
    Schema.decodeSync(CustomCatalogSource)({
      name: "labs",
      url: new URL("/registry/v1/labs.json", window.location.origin).href,
    }),
  );
  await expect
    .element(page.getByText("Load catalogs from this link?"))
    .not.toBeInTheDocument();
});

test("keeps an existing recipe link without sources on the official catalog", async () => {
  await renderRecipeBuilder("/builder?name=existing");
  await expect.poll(lastRequestedSources).toEqual(["official"]);
});

test("allows an explicit fallback when the default Labs catalog fails", async () => {
  workerCalls.catalogFailure = new RecipeBuilderRpcError({
    message: "Labs unavailable",
    failedSource: {
      name: "labs",
      sourceUrl: `${window.location.origin}/registry/v1/labs.json`,
    },
  });
  await renderRecipeBuilder();
  await expect
    .element(page.getByText("Catalog labs unavailable"))
    .toBeVisible();
  assert.deepStrictEqual(lastRequestedSources(), ["official", "labs"]);

  workerCalls.catalogFailure = undefined;
  await page.getByRole("button", { name: "Continue without Labs" }).click();
  await expect.poll(lastRequestedSources).toEqual(["official"]);
  await targetsStep();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
});

const openQueueOptions = async (params = "") => {
  await renderRecipeBuilder(`/builder?name=queue${params}`);
  await targetsStep();
  await chooseTarget("CLI");
  await page
    .getByRole("button", { name: "Configure modules for jobs, cli" })
    .click();

  return page.getByRole("checkbox", { name: /Persisted Queue/ });
};

test("enables Persisted Queue under Bun", async () => {
  const queue = await openQueueOptions();

  await expect.element(queue).toBeEnabled();
});

test.each([
  ["Node", "&runtime=node&package-manager=npm"],
  ["Deno", "&runtime=deno"],
])("explains why Persisted Queue is disabled under %s", async (_, params) => {
  const queue = await openQueueOptions(params);

  await expect.element(queue).toBeDisabled();
  await expect
    .element(page.getByText("Supported runtimes: bun."))
    .toBeVisible();
});

test("selects and clears CAFE as a shareable stack preset", async () => {
  await renderRecipeBuilder();
  await targetsStep();
  const picker = page.getByRole("radiogroup", { name: "Stack presets" });
  const preset = picker.getByRole("radio", { name: "CAFE Starter" });
  const none = picker.getByRole("radio", { name: "None" });

  const selectedTargets = () =>
    new URLSearchParams(
      page.getByLabelText("Recipe URL search").element().textContent ?? "",
    ).getAll("target");

  await expect.element(none).toBeChecked();
  await picker.getByText("CAFE Starter", { exact: true }).click();
  await expect.element(preset).toBeChecked();
  await expect
    .poll(selectedTargets)
    .toContain("workspace/my-effect-app:workspace-alchemy-cafe");
  await expect.element(preset).toHaveFocus();
  await userEvent.keyboard("{ArrowUp}");
  await expect.element(none).toBeChecked();
  await expect.element(none).toHaveFocus();
  await expect.element(preset).not.toBeChecked();
  await expect.poll(selectedTargets).toEqual([]);
});

test("adds a target before editing its modules in the inline overview", async () => {
  await renderRecipeBuilder("/builder", appStyles);
  await page.getByRole("button", { name: "Next: Explore targets" }).click();

  const add = page.getByRole("button", {
    name: "Add React Client",
    exact: true,
  });

  const picker = page.getByRole("list", { name: "Target types" });

  const targetDescription = "A frontend application built with React";

  await expect.element(add).not.toBeInTheDocument();
  await picker.getByText(targetDescription, { exact: true }).click();
  await expect.element(add).toBeEnabled();
  await expect
    .element(page.getByText("apps/client-web", { exact: true }))
    .toBeVisible();
  assert.strictEqual(
    page.getByLabelText("Recipe URL search").element().textContent,
    "",
  );
  await add.click();
  await page
    .getByRole("button", { name: "Configure modules for web, client-react" })
    .click();
  await page.getByText("Target settings", { exact: true }).click();
  await expect.element(page.getByLabelText("Target name")).toHaveValue("");
  await expect
    .element(page.getByLabelText("Target name"))
    .toHaveAttribute("placeholder", "Default");
  await expect
    .element(page.getByLabelText("Target name"))
    .toHaveAccessibleDescription(/Leave blank to use apps\/client-web/);
  await page.getByText("Target settings", { exact: true }).click();

  const description = page.getByText(
    "REST API client with Effect Atom and typed HttpApiClient",
    { exact: true },
  );

  await expect.element(description).not.toBeInTheDocument();
  await page
    .getByRole("button", { name: "Details for HTTP API Client", exact: true })
    .click();
  await expect.element(description).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(description).not.toBeInTheDocument();
  await page.getByText("HTTP API Client", { exact: true }).click();
  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByText("Included by HTTP API Client in client-react/", {
        exact: true,
      }),
    )
    .toBeVisible();

  const dependencies = page.getByRole("list", {
    name: "Dependencies of HTTP API Client",
  });

  await expect
    .element(dependencies.getByText("HTTP API Contracts", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("package/domain", { exact: true }))
    .not.toBeInTheDocument();
  await dependencies
    .getByRole("button", { name: "Details for HTTP API Contracts" })
    .click();
  await expect
    .element(
      page.getByRole("dialog").getByText("package/domain", { exact: true }),
    )
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await page.getByText("HTTP API Client", { exact: true }).click();
  await expect.element(dependencies).not.toBeInTheDocument();
});

test("opens with project fields and Tooling while Catalogs stays collapsed", async () => {
  await renderRecipeBuilder();

  await expect
    .element(page.getByRole("heading", { name: "Recipe builder", level: 1 }))
    .toBeVisible();
  await expect.element(page.getByLabelText("Project name")).toBeVisible();
  const tooling = page.getByRole("button", { name: /^Tooling/u });
  await expect.element(tooling).toHaveAttribute("aria-expanded", "true");
  await expect.element(page.getByLabelText("TypeScript")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /^Catalogs/u }))
    .toHaveAttribute("aria-expanded", "false");
  await tooling.click();
  await expect.element(tooling).toHaveAttribute("aria-expanded", "false");
  await expect
    .element(page.getByRole("checkbox", { name: /^Database/u }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("radio", { name: "SQLite" }))
    .not.toBeInTheDocument();
});

test("should leave an invalid shared recipe URL visible without previewing a fallback", async () => {
  await renderRecipeBuilder("/builder?target=server/api:");
  await targetsStep();

  await expect
    .element(page.getByText("Shared recipe could not be restored"))
    .toBeVisible();
  await expect
    .element(page.getByText("Loading the recipe catalog"))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByLabelText("Recipe URL search"))
    .toHaveTextContent("?target=server/api:");
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
  await expect
    .element(page.getByRole("button", { name: "Share recipe" }))
    .toBeDisabled();
});

test("should replace valid URL edits and reset the existing form for external navigation", async () => {
  await renderRecipeBuilder();

  await page.getByLabelText("Project name").fill("local-recipe");
  await expect
    .poll(() => page.getByLabelText("Recipe URL search").element().textContent)
    .toContain("?name=local-recipe");
  await expect
    .poll(sharedCatalogParams)
    .toEqual([
      "official",
      `labs=${window.location.origin}/registry/v1/labs.json`,
    ]);
  await expect
    .element(page.getByLabelText("Project name"))
    .toHaveValue("local-recipe");

  await page.getByRole("button", { name: "Load shared recipe" }).click();
  await expect
    .element(page.getByLabelText("Project name"))
    .toHaveValue("shared-recipe");

  await page.getByRole("button", { name: "Clear shared recipe" }).click();
  await expect
    .element(page.getByLabelText("Project name"))
    .toHaveValue("my-effect-app");
});

test("should keep Bun selected after rapidly changing the Node package manager", async () => {
  await renderRecipeBuilder();

  const bunRuntime = page.getByRole("button", { name: "Bun" });
  const packageManager = page.getByLabelText("Package manager");
  await expect.element(bunRuntime).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Node" }).click();
  await packageManager.click();
  await page.getByRole("option", { name: "npm", exact: true }).click();
  await bunRuntime.click();

  await expect.element(bunRuntime).toHaveAttribute("aria-pressed", "true");
  await expect.element(packageManager).not.toBeInTheDocument();
  await expect
    .poll(() => page.getByLabelText("Recipe URL search").element().textContent)
    .not.toContain("runtime=node");
  await expect
    .poll(() => page.getByLabelText("Recipe URL search").element().textContent)
    .not.toContain("package-manager=");
});

test("should expose Deno configuration choices", async () => {
  await renderRecipeBuilder();

  await expect
    .element(page.getByRole("button", { name: /^Tooling.*TS 7\b/u }))
    .toBeVisible();
  await page.getByRole("button", { name: "Deno" }).click();

  await expect
    .element(page.getByLabelText("Package manager"))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: /^Tooling.*TS 6\b/u }))
    .toBeVisible();
  await expect.element(page.getByLabelText("TypeScript")).toBeEnabled();
  await expect
    .element(page.getByLabelText("TypeScript"))
    .toHaveTextContent("TypeScript 6");
  await expect.element(page.getByLabelText("Monorepo")).toBeEnabled();
  await page.getByLabelText("Monorepo").click();
  await expect
    .element(
      page.getByRole("option", {
        name: "Turborepo (unavailable with deno)",
      }),
    )
    .toBeDisabled();
  await expect.element(page.getByLabelText("Lint")).toBeEnabled();
  await expect.element(page.getByLabelText("Format")).toBeEnabled();
  await expect
    .poll(() => page.getByLabelText("Recipe URL search").element().textContent)
    .toContain("runtime=deno");
});

test("keeps compatible and cleared tooling when switching to Deno", async () => {
  await renderRecipeBuilder();

  await page.getByLabelText("Monorepo").click();
  await page.getByRole("option", { name: "Turborepo" }).click();
  await expect
    .element(page.getByLabelText("Monorepo"))
    .toHaveTextContent("Turborepo");

  await page.getByLabelText("Lint").click();
  await page.getByRole("option", { name: "Biome" }).click();
  await page.getByLabelText("Test", { exact: true }).click();
  await page.getByRole("option", { name: "None" }).click();

  await page.getByRole("button", { name: "Deno" }).click();

  await expect
    .element(page.getByLabelText("Monorepo"))
    .toHaveTextContent("None");
  await expect.element(page.getByLabelText("Lint")).toHaveTextContent("Biome");
  await expect
    .element(page.getByLabelText("Test", { exact: true }))
    .toHaveTextContent("None");

  const shared = () =>
    new URLSearchParams(
      page.getByLabelText("Recipe URL search").element().textContent ?? "",
    );

  await expect.poll(() => shared().get("monorepo")).toBeNull();
  await expect.poll(() => shared().get("lint")).toBe("biome");
  await expect.poll(() => shared().get("test")).toBe("");
});

test("should disable and clear Husky when Git is turned off", async () => {
  await renderRecipeBuilder();

  const git = page.getByRole("button", { name: /^Git/u });

  const husky = page.getByRole("button", {
    name: /^Husky \+ lint-stagedRun staged-file format and lint tasks before each commit$/u,
  });

  await expect.element(husky).toBeEnabled();
  await husky.click();
  await expect.element(husky).toHaveAttribute("aria-pressed", "true");

  await git.click();

  await expect.element(husky).toBeDisabled();
  await expect.element(husky).toHaveAttribute("aria-pressed", "false");
});

test("should generate a usable preview when the user completes a valid Selection", async () => {
  await renderRecipeBuilder();

  await openReactTarget();
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("sdk/web");
  await page.getByText("HTTP API Client", { exact: true }).click();

  await expect
    .poll(() =>
      new URLSearchParams(
        page.getByLabelText("Recipe URL search").element().textContent ?? "",
      ).getAll("target"),
    )
    .toContain(
      "client-react/sdk/web:config-typescript-vite,client-react-http-api",
    );
  await expect
    .element(page.getByText("4 resolved targets").first())
    .toBeVisible();
  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();

  const domainTarget = page.getByRole("button", {
    name: "Configure modules for domain, package",
  });

  await expect.element(domainTarget).toBeVisible();
  await page.getByText("HTTP API Client", { exact: true }).click();
  await expect.element(domainTarget).not.toBeInTheDocument();
});

test("selects a database-backed module after choosing its provider", async () => {
  await renderRecipeBuilder();
  await openReactTarget();

  const todoModule = page.getByRole("checkbox", { name: /Todo List/u });
  const providers = page.getByRole("radiogroup", { name: "Database provider" });
  await expect.element(todoModule).toBeEnabled();
  await page.getByText("Todo List", { exact: true }).click();
  await expect
    .element(page.getByRole("radio", { name: "SQLite" }))
    .not.toBeChecked();
  await expect
    .element(page.getByRole("radio", { name: "Postgres" }))
    .not.toBeChecked();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
  await expect
    .element(page.getByLabelText("Command to run locally"))
    .toHaveTextContent("Choose a database provider in Targets & files");

  await page.getByText("Target settings", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove target db", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Configure modules for web, client-react" })
    .click();
  await expect.element(todoModule).not.toBeChecked();
  await page.getByText("Todo List", { exact: true }).click();

  await providers.getByText("SQLite", { exact: true }).click();
  await page.getByText("Target settings", { exact: true }).click();
  await expect
    .element(
      page.getByRole("button", { name: "Remove target db", exact: true }),
    )
    .toBeDisabled();
  await expect
    .element(page.getByText("Remove Todo List to remove the database."))
    .toBeVisible();

  const selectedTargets = () =>
    new URLSearchParams(
      page.getByLabelText("Recipe URL search").element().textContent ?? "",
    ).getAll("target");

  await expect
    .poll(selectedTargets)
    .toContain("package-db/db:package-db-sqlite");

  await providers.getByText("Postgres", { exact: true }).click();
  await expect
    .poll(selectedTargets)
    .toContain("package-db/db:package-db-postgres");
  await expect
    .poll(selectedTargets)
    .not.toContain("package-db/db:package-db-sqlite");
});

test("should name only the source module after restoring an implied database recipe", async () => {
  await renderRecipeBuilder(
    "/builder?name=shared&target=client-react%2Fweb%3Aconfig-typescript-vite%2Cclient-react-http-api-todos&target=package-db%2Fdb%3Apackage-db-sqlite&target=server%2Fapi%3Aserver-http-api-todos",
  );
  await targetsStep();
  await page
    .getByRole("button", { name: "Configure modules for db, package-db" })
    .click();

  await expect
    .element(page.getByText("Remove Todo List to remove the database."))
    .toBeVisible();
  await expect
    .element(page.getByText(/Todo List and Todo Endpoints \(HTTP API\)/u))
    .not.toBeInTheDocument();
});

test("should log a share after copying a valid recipe link", async ({
  onTestFinished,
}) => {
  const clipboard = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockResolvedValue();

  const track = vi.fn<NonNullable<Window["umami"]>["track"]>();
  vi.stubGlobal("umami", { track });
  onTestFinished(() => {
    clipboard.mockRestore();
    vi.unstubAllGlobals();
  });

  await renderRecipeBuilder();
  await targetsStep();

  await expect
    .element(page.getByRole("button", { name: "Share recipe" }))
    .toBeEnabled();
  await page.getByRole("button", { name: "Share recipe" }).click();

  await vi.waitFor(() => {
    expect(track).toHaveBeenCalledWith("recipe-shared", {
      selected_target_count: 0,
      resolved_target_count: 1,
      selected_module_count: 0,
      runtime: "bun",
      package_manager: "bun",
      file_count: 1,
    });
  });
  expect(clipboard).toHaveBeenCalledExactlyOnceWith(
    new URL("/builder", window.location.origin).href,
  );
});

test("blocks preview when a blank and named selection resolve to the same target", async () => {
  await renderRecipeBuilder("/builder?target=server%2F&target=server%2Fapi");

  await expect
    .element(
      page.getByText("Two selections refer to the same target.", {
        exact: false,
      }),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
});

test("should remove unsupported modules when a renamed target resolves a different catalog", async () => {
  await renderRecipeBuilder();

  await openReactTarget();
  await page.getByText("HTTP API Client", { exact: true }).click();
  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toBeVisible();

  workerCalls.reconcileModules = true;
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("renamed-web");
  await expect
    .element(page.getByText(/could not be resolved in the current catalog/u))
    .toBeVisible();
  await expect
    .element(page.getByText("HTTP API Client", { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .poll(() => page.getByLabelText("Recipe URL search").element().textContent)
    .not.toContain("client-react-http-api");
});

test("should open a shared recipe whose unnamed target has no catalog default yet", async () => {
  await renderRecipeBuilder("/builder?name=lib-app&target=package-library%2F");

  await expect
    .element(page.getByRole("heading", { name: "Recipe builder" }))
    .toBeVisible();
});

test("should disclose an unresolved module from a shared recipe", async () => {
  await renderRecipeBuilder(
    "/builder?target=client-react%2Fweb%3Amissing-module",
  );

  await page
    .getByRole("button", { name: "Configure modules for web, client-react" })
    .click();
  await expect.element(page.getByText(/missing-module/u)).toBeVisible();
  await expect
    .element(page.getByText(/could not be resolved in the current catalog/u))
    .toBeVisible();
});

test("should reconcile a rename after its delayed catalog request completes", async () => {
  await renderRecipeBuilder();

  await openReactTarget();
  await page.getByText("HTTP API Client", { exact: true }).click();
  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toBeVisible();

  workerCalls.reconcileModules = true;
  workerCalls.deferIdentityCatalog = true;
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("renamed-web");
  await expect.poll(() => workerCalls.pendingIdentityCatalogs.length).toBe(1);
  await expect
    .element(page.getByText("HTTP API Client", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("HTTP API Contracts", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Loading options…"))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("No optional modules for this target."))
    .not.toBeInTheDocument();

  const pendingIdentity = workerCalls.pendingIdentityCatalogs[0];
  assert.strictEqual(pendingIdentity?.interrupted, false);

  workerCalls.deferIdentityCatalog = false;
  pendingIdentity?.complete();

  await expect
    .element(page.getByText(/could not be resolved in the current catalog/u))
    .toBeVisible();
  assert.strictEqual(pendingIdentity?.interrupted, false);
});

test("should retain modules when a duplicate target name becomes unique", async () => {
  await renderRecipeBuilder();

  await openReactTarget();
  await expect
    .element(page.getByText("HTTP API Client", { exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Add another target" }).click();
  await chooseTarget("React Client");
  await page
    .getByRole("button", { name: "Configure modules for web, client-react" })
    .click();

  const requestCount = workerCalls.catalogRequests.length;
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("client-web-2");
  await expect
    .poll(() => workerCalls.catalogRequests.length)
    .toBeGreaterThan(requestCount);
  await expect
    .element(
      page.getByText("Target names must be unique within a target kind."),
    )
    .toBeVisible();

  workerCalls.deferIdentityCatalog = true;
  await page.getByLabelText("Target name").fill("renamed-web");
  await expect.poll(() => workerCalls.pendingIdentityCatalogs.length).toBe(1);
  await expect
    .element(page.getByText("HTTP API Client", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("No optional modules for this target."))
    .not.toBeInTheDocument();
});

test("should disable stale modules when renamed catalog resolution fails", async () => {
  await renderRecipeBuilder();

  await openReactTarget();
  workerCalls.failCatalogOnce = true;
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("renamed-web");

  await expect
    .element(page.getByRole("button", { name: "Retry catalog" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("checkbox", { name: /HTTP API Client/u }))
    .toBeDisabled();
  await expect
    .element(page.getByText("HTTP API Client", { exact: true }))
    .toBeVisible();
});

test("should generate a usable preview when the selected target has no modules", async () => {
  await renderRecipeBuilder();

  await targetsStep();
  await chooseTarget("MCP Server");

  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp, server-mcp",
      }),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
  await expect
    .element(page.getByLabelText("Command to run locally"))
    .toHaveTextContent("bunx stack-effect create my-effect-app");
});

test("should hold previews until a retry succeeds when the catalog load failed", async () => {
  workerCalls.failCatalogOnce = true;
  await renderRecipeBuilder();
  await targetsStep();

  await expect
    .element(page.getByRole("button", { name: "Retry catalog" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
  await expect
    .element(page.getByRole("button", { name: "Retry catalog" }))
    .toBeVisible();
  await expect
    .element(page.getByText("Preview could not be generated"))
    .not.toBeInTheDocument();

  await page.getByRole("button", { name: "Retry catalog" }).click();

  await expect
    .element(page.getByRole("button", { name: "Retry catalog" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
});

test("should wait for the catalog before enabling the preview", async () => {
  workerCalls.deferIdentityCatalog = true;
  await renderRecipeBuilder();
  await targetsStep();

  await expect
    .element(page.getByText("Loading the recipe catalog"))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
  await expect.poll(() => workerCalls.pendingIdentityCatalogs.length).toBe(1);
  workerCalls.pendingIdentityCatalogs[0]?.complete();

  await setupStep();
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect.poll(currentCatalogCount).toBe(2);
  await targetsStep();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
});

test("should keep previews usable when the official catalog is served from cache", async () => {
  workerCalls.catalogWarning = "stale";
  await renderRecipeBuilder();
  await targetsStep();

  await expect
    .element(page.getByText("Using cached catalog official"))
    .toBeVisible();
  await expect
    .element(page.getByText(/docs.example.test\/registry\/v1\/catalog.json/u))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
});

test("fits a long registry URL and a retry touch target in the mobile cache notice", async () => {
  const { innerWidth, innerHeight } = window;
  const { default: styles } = await import("../../../app/app.css?inline");
  const stylesheet = document.createElement("style");
  stylesheet.textContent = styles;
  const url = `https://registry.example.test/${"a".repeat(96)}/catalog.json`;
  workerCalls.officialCatalogUrl = url;
  workerCalls.catalogWarning = "stale";
  await page.viewport(320, 720);
  document.head.append(stylesheet);

  try {
    await renderRecipeBuilder();

    const notice = page.getByRole("status").filter({
      hasText: "Using cached catalog official",
    });

    const message = notice.getByText(url, { exact: false });
    await expect.element(message).toBeVisible();
    const description = message.element();
    expect(description.scrollWidth).toBeLessThanOrEqual(
      description.clientWidth,
    );

    const alert = notice.element().getBoundingClientRect();
    const retry = notice.getByRole("button", { name: "Retry catalog" });
    const target = retry.element().getBoundingClientRect();
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.bottom).toBeLessThanOrEqual(alert.bottom);
  } finally {
    stylesheet.remove();
    await page.viewport(innerWidth, innerHeight);
  }
});

test("keeps file rows and source visible when a path wraps in a short desktop pane", async () => {
  const { innerWidth, innerHeight } = window;
  const stylesheet = document.createElement("style");
  stylesheet.textContent = appStyles;
  await page.viewport(1024, 450);
  document.head.append(stylesheet);

  try {
    const path =
      "apps/web/src/components/generated/preview/configuration/generated-configuration-with-a-long-name.ts";

    await render(
      <div style={{ width: 523 }}>
        <RepositoryWorkspace
          files={[{ path, contents: "export const config = 1;\n" }]}
          changes={[]}
        />
      </div>,
    );

    const divider = page.getByRole("separator");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "25");
    await divider.click();
    await userEvent.keyboard("{Home}");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "18");
    await userEvent.keyboard("{End}");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "65");

    const filePath = page.getByRole("region", {
      name: "File path",
      exact: true,
    });

    await expect.element(filePath).toHaveTextContent(path);
    await expect.element(filePath).toHaveAttribute("tabindex", "0");

    const tree = page.getByRole("tree", { name: "Generated files" });
    const preview = page.getByRole("region", { name: path, exact: true });
    await expect.element(preview).toHaveTextContent("export const config = 1;");

    await expect
      .poll(() => {
        const row = tree
          .getByRole("treeitem")
          .first()
          .element()
          .getBoundingClientRect();

        return tree.element().getBoundingClientRect().bottom - row.bottom;
      })
      .toBeGreaterThanOrEqual(0);

    await expect
      .poll(() => {
        const source = preview.element().querySelector("[data-line]");
        assert.exists(source);

        return (
          preview.element().getBoundingClientRect().bottom -
          source.getBoundingClientRect().bottom
        );
      })
      .toBeGreaterThanOrEqual(0);
  } finally {
    stylesheet.remove();
    await page.viewport(innerWidth, innerHeight);
  }
});

test("tabs to the selected file after refreshing the collapsed repository", async () => {
  const { innerWidth, innerHeight } = window;
  await page.viewport(1550, 900);

  try {
    await renderRecipeBuilder("/builder", appStyles);

    const repository = page.getByRole("region", {
      name: "Generated repository",
    });

    const toggle = repository.getByRole("button", {
      name: /Generated repository/u,
    });

    const selectedFile = repository.getByRole("treeitem", {
      name: "stack.effect.json",
      selected: true,
    });

    await expect.element(selectedFile).toBeVisible();

    await toggle.click();
    await expect.element(selectedFile).not.toBeInTheDocument();
    await page.getByLabelText("Project name").fill("refreshed-recipe");
    await expect
      .poll(() => repository.element().textContent)
      .toContain("refreshed-recipe");
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await userEvent.keyboard("{Tab}");
    await expect.element(selectedFile).toHaveFocus();
  } finally {
    await page.viewport(innerWidth, innerHeight);
  }
});

test("should clear the cached-catalog notice when a retried catalog load is current", async () => {
  workerCalls.catalogWarning = "stale";
  await renderRecipeBuilder();
  await expect
    .element(page.getByText("Using cached catalog official"))
    .toBeVisible();

  workerCalls.catalogWarning = undefined;
  await page.getByRole("button", { name: "Retry catalog" }).click();

  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect.poll(currentCatalogCount).toBe(2);
  await expect
    .element(page.getByText("Using cached catalog official"))
    .not.toBeInTheDocument();
});

test("should keep a current preview usable when browser storage fails", async () => {
  workerCalls.catalogWarning = "persistence";
  await renderRecipeBuilder();
  await targetsStep();

  await expect
    .element(page.getByText("Catalog official could not be saved"))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
});

test.each(["sdk//web", "."])(
  "should retain the last valid preview for invalid target name %s",
  async (name) => {
    await renderRecipeBuilder();
    await targetsStep();

    const command = page.getByLabelText("Command to run locally");
    await expect
      .element(command)
      .toHaveTextContent("bunx stack-effect create my-effect-app");

    await openReactTarget();
    await page.getByText("Target settings", { exact: true }).click();
    await page.getByLabelText("Target name").fill(name);

    await expect
      .element(page.getByText("1 file", { exact: true }))
      .toBeVisible();
    await expect
      .element(command)
      .toHaveTextContent(
        "Complete every target configuration to generate a command",
      );
    await expect
      .element(page.getByRole("button", { name: "Copy command" }))
      .toBeDisabled();

    await page.getByLabelText("Target name").fill("client");
    await expect
      .element(page.getByRole("button", { name: "Copy command" }))
      .toBeEnabled();
  },
);

test("should show a validation error for a dot project name and recover", async () => {
  await renderRecipeBuilder();

  const name = page.getByLabelText("Project name");
  const next = page.getByRole("button", { name: /Next: Explore targets/u });
  await name.fill(".");
  await userEvent.keyboard("{Tab}");

  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await expect
    .element(name)
    .toHaveAccessibleDescription(
      "Use a project name that is a single safe directory name.",
    );
  await expect
    .element(
      page.getByText(
        "Use a project name that is a single safe directory name.",
      ),
    )
    .toBeVisible();
  await expect.element(next).toBeDisabled();

  await name.fill("my-project");
  await expect.element(next).toBeEnabled();
  await next.click();
  await expect
    .element(page.getByLabelText("Command to run locally"))
    .toHaveTextContent("bunx stack-effect create my-project");
});

test("should show the newest preview when an older request completes after it is superseded", async () => {
  await renderRecipeBuilder();

  const preview = page
    .getByRole("region", { name: "stack.effect.json", exact: true })
    .first();

  await expect
    .poll(() => preview.element().textContent)
    .toContain("my-effect-app");
  workerCalls.deferPreviews = true;
  await page.getByLabelText("Project name").fill("first-name");
  await expect.poll(() => workerCalls.pendingPreviews.length).toBe(1);
  await page.getByLabelText("Project name").fill("second-name");
  await expect.poll(() => workerCalls.pendingPreviews.length).toBe(2);

  workerCalls.pendingPreviews[0]?.complete();
  await expect
    .poll(() => preview.element().textContent)
    .toContain("my-effect-app");
  workerCalls.pendingPreviews[1]?.complete();
  await expect
    .poll(() => preview.element().textContent)
    .toContain("second-name");
});

test("should ask before loading when a shared link names a custom catalog", async () => {
  await renderRecipeBuilder(sharedExtLink);

  await expect
    .element(page.getByText("Load catalogs from this link?"))
    .toBeVisible();
  await expect.element(page.getByText(`ext · ${extUrl}`)).toBeVisible();
  assert.lengthOf(workerCalls.catalogRequests, 0);

  await page.getByRole("button", { name: "Load these catalogs" }).click();

  await expect.poll(lastRequestedSources).toEqual(["official", "ext"]);
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect.poll(currentCatalogCount).toBe(2);
  await expect.poll(sharedCatalogParams).toEqual(["official", `ext=${extUrl}`]);
});

test("should keep asking when a visitor edits the catalogs before loading a shared link", async () => {
  await renderRecipeBuilder(sharedExtLink);
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  await page.getByRole("button", { name: "Remove catalog official" }).click();

  await expect
    .element(page.getByText("Load catalogs from this link?"))
    .toBeVisible();
  assert.lengthOf(workerCalls.catalogRequests, 0);
});

test("should start over with the official catalog when a visitor declines", async () => {
  await renderRecipeBuilder(sharedExtLink);

  await page
    .getByRole("button", { name: "Start with the official catalog" })
    .click();

  await expect.poll(lastRequestedSources).toEqual(["official"]);
  assert.strictEqual(
    workerCalls.catalogRequests.some((request) =>
      request.sources.some((source) => source.name === "ext"),
    ),
    false,
  );
  await expect.poll(sharedCatalogParams).toEqual([]);
});

test("should load a shared link without the official catalog", async () => {
  await renderRecipeBuilder(customOnlyLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();

  await expect.poll(lastRequestedSources).toEqual(["ext"]);

  await expect
    .element(page.getByRole("combobox", { name: "Monorepo" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("checkbox", { name: /^Database/u }))
    .not.toBeInTheDocument();
  await expect.poll(sharedCatalogParams).toEqual([`ext=${extUrl}`]);
});

test("should request the remaining catalogs when the official catalog is removed and added back", async () => {
  await renderRecipeBuilder(sharedExtLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();
  await expect.poll(lastRequestedSources).toEqual(["official", "ext"]);
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  await page.getByRole("button", { name: "Remove catalog official" }).click();
  await expect.poll(lastRequestedSources).toEqual(["ext"]);
  await expect.poll(sharedCatalogParams).toEqual([`ext=${extUrl}`]);

  await page.getByRole("button", { name: "Add catalog official" }).click();
  await expect.poll(lastRequestedSources).toEqual(["official", "ext"]);
});

test("keeps an unavailable lint choice clearable after removing its catalog", async () => {
  await renderRecipeBuilder(`${sharedExtLink}&lint=biome`);
  await page.getByRole("button", { name: "Load these catalogs" }).click();
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await page.getByRole("button", { name: "Remove catalog official" }).click();
  const lint = page.getByRole("combobox", { name: "Lint" });
  await expect.element(lint).toHaveAttribute("aria-invalid", "true");
  await expect
    .element(lint)
    .toHaveAccessibleDescription(
      "Checks code for common mistakes. biome is unavailable. Choose another option.",
    );
  await lint.click();
  await page.getByRole("option", { name: "None" }).click();
  await expect.element(lint).not.toBeInTheDocument();
});

test("should prevent removing the last catalog when only one remains", async () => {
  await renderRecipeBuilder(customOnlyLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();
  await expect.poll(lastRequestedSources).toEqual(["ext"]);
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  await expect
    .element(page.getByRole("button", { name: "Remove catalog ext" }))
    .toBeDisabled();
});

test("should keep the official catalog while a selected catalog requires it", async () => {
  workerCalls.requiresOfficial = ["ext"];
  await renderRecipeBuilder(sharedExtLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect.poll(currentCatalogCount).toBe(2);

  await expect
    .element(page.getByRole("button", { name: "Remove catalog official" }))
    .toBeDisabled();
  await expect
    .element(page.getByText(/stays selected because ext requires it/u))
    .toBeVisible();
});

test("should explain why retrying can fix a cached catalog mismatch", async () => {
  workerCalls.catalogFailure = new RecipeBuilderRpcError({
    message: "Selected catalogs do not compose.",
    issues: [
      { code: "missing-reference", message: "Required module is missing." },
    ],
    sources: [
      {
        name: "official",
        sourceUrl: "https://example.test/official.json",
        requires: [],
        freshness: "cached",
      },
    ],
  });

  await renderRecipeBuilder();

  await expect
    .element(page.getByText("Required module is missing."))
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        "Used cached catalogs for official. Retry when the catalog sources are reachable.",
      ),
    )
    .toBeVisible();
  const retryButton = page.getByRole("button", { name: "Retry catalog" });
  await expect.element(retryButton).toBeVisible();
  await expect.element(retryButton).toBeEnabled();
});

test("should offer the official catalog when a selected catalog requires it", async () => {
  workerCalls.requiresOfficial = ["ext"];
  workerCalls.catalogFailure = new RecipeBuilderRpcError({
    message: "Selected catalogs do not compose.",
    issues: [
      {
        code: "missing-source",
        message:
          "Source ext requires the official catalog, which is not selected; select it with --catalog official",
      },
    ],
    sources: [
      {
        name: "ext",
        sourceUrl: extUrl,
        requires: ["official"],
        freshness: "current",
      },
    ],
  });
  await renderRecipeBuilder(customOnlyLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();

  await expect
    .element(page.getByText("Selected catalogs do not combine"))
    .toBeVisible();
  workerCalls.catalogFailure = undefined;
  await page.getByRole("button", { name: "Add the official catalog" }).click();

  await expect.poll(lastRequestedSources).toEqual(["official", "ext"]);
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect.poll(currentCatalogCount).toBe(2);
});

test("should load the catalog without asking again when the visitor adds it", async () => {
  await renderRecipeBuilder();
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  await page.getByLabelText("Catalog name").fill("ext");
  await page.getByLabelText("Catalog URL").fill(extUrl);
  await page.getByRole("button", { name: "Add catalog" }).click();

  await expect.poll(lastRequestedSources).toEqual(["official", "labs", "ext"]);
  await expect
    .element(page.getByText("Load catalogs from this link?"))
    .not.toBeInTheDocument();
  await expect
    .poll(sharedCatalogParams)
    .toEqual([
      "official",
      `labs=${window.location.origin}/registry/v1/labs.json`,
      `ext=${extUrl}`,
    ]);

  await page.getByRole("button", { name: "Remove catalog ext" }).click();
  await expect.poll(lastRequestedSources).toEqual(["official", "labs"]);
});

test("should reject an invalid catalog entry without changing the selection", async () => {
  await renderRecipeBuilder();
  const requests = workerCalls.catalogRequests.length;
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  await page.getByLabelText("Catalog name").fill("ext");
  await page
    .getByLabelText("Catalog URL")
    .fill("http://ext.example.test/v1.json");
  await page.getByRole("button", { name: "Add catalog" }).click();

  await expect.element(page.getByText(/an https URL/u)).toBeVisible();
  assert.strictEqual(
    workerCalls.catalogRequests
      .slice(requests)
      .some((request) => request.sources.length > 1),
    false,
  );
});

test("should name the catalog that failed to load when a custom catalog is unavailable", async () => {
  workerCalls.catalogFailure = new RecipeBuilderRpcError({
    message: "Could not load catalog source ext.",
    failedSource: { name: "ext", sourceUrl: extUrl },
    causes: [`Could not fetch catalog from ${extUrl}.`],
  });
  await renderRecipeBuilder(sharedExtLink);
  await page.getByRole("button", { name: "Load these catalogs" }).click();

  await expect.element(page.getByText("Catalog ext unavailable")).toBeVisible();
  await page.getByRole("button", { name: /^Catalogs/u }).click();
  await expect
    .element(
      page
        .getByRole("list", { name: "Selected catalogs" })
        .getByRole("listitem")
        .filter({ hasText: extUrl })
        .getByText("Failed"),
    )
    .toBeVisible();
  await targetsStep();
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeDisabled();
});

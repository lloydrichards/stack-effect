import { OfficialCatalogLayer } from "@repo/catalog-official/service";
import { CatalogReader } from "@repo/catalog/Catalog";
import {
  RecipeProviderStrategy,
  RecipeTargetString,
} from "@repo/domain/Recipe";
import { StackConfigDefaults } from "@repo/domain/StackConfig";
import { BlueprintResolver } from "@repo/scaffold/Blueprint";
import { Finalizer } from "@repo/scaffold/Finalize";
import { Planner } from "@repo/scaffold/Plan";
import { RecipeResolver } from "@repo/scaffold/Recipe";
import { Effect, FileSystem, Layer, Option, Schema } from "effect";
import { Box } from "effect-boxes";
import { buildConfig } from "../src/commands/create";
import { formatBlueprint, formatPlan } from "../src/components/ScaffoldTree";
import { prepareCapturedScaffold } from "../src/service/ScaffoldPreparation";

const examples = [
  {
    id: "chat",
    label: "AI Chat",
    summary: "A React chat app with an Effect RPC server.",
    targets: [
      "client-react/web:client-react-chat",
      "server/api:server-chat-rpc",
    ],
  },
  {
    id: "ask",
    label: "CLI Ask",
    summary: "Send a single AI prompt from the terminal.",
    targets: ["cli/app:cli-command-chat-ask"],
  },
  {
    id: "mcp",
    label: "MCP Server",
    summary: "A minimal server for MCP tools.",
    targets: ["server-mcp/"],
  },
];

const preview = Effect.fnUntraced(function* ({
  id,
  label,
  summary,
  targets,
}: (typeof examples)[number]) {
  const fs = yield* FileSystem.FileSystem;
  const catalog = yield* CatalogReader;
  const defaults = yield* StackConfigDefaults;
  const recipes = yield* RecipeResolver;
  const blueprints = yield* BlueprintResolver;
  const repositoryRoot = yield* fs.makeTempDirectoryScoped();

  const config = buildConfig(
    "demo-" + id,
    defaults.runtime,
    {
      catalog,
      typescript: Option.none(),
      telemetry: Option.none(),
      monorepo: Option.none(),
      lint: Option.none(),
      format: Option.none(),
      test: Option.none(),
      catalogs: Option.none(),
    },
    defaults,
  );

  const selection = yield* recipes.resolve(
    {
      targets: yield* Schema.decodeEffect(Schema.Array(RecipeTargetString))(
        targets,
      ),
    },
    {
      config,
      providerStrategy: RecipeProviderStrategy.cases["fail-on-ambiguous"].make(
        {},
      ),
    },
  );

  const blueprint = yield* blueprints.resolve(selection, config);

  const { plan, scripts, preview } = yield* prepareCapturedScaffold({
    blueprint,
    config,
    repositoryRoot,
  });

  const { apply } = yield* preview([]);
  const query = new URLSearchParams({ name: config.name });

  for (const target of targets) query.append("target", target);
  query.set("no-git", "");

  return {
    id,
    label,
    summary,
    builderHref: "/builder?" + query,
    createCommand: recipes.renderCreateCommand({ config, selection }),
    blueprint: Box.renderPrettySync(formatBlueprint(blueprint).content),
    apply: Box.renderPrettySync(formatPlan(plan).tree),
    totals: [
      apply.created.length + " create",
      apply.modified.length + " modify",
      apply.skipped.length + " skip",
    ].join(" · "),
    finalize: scripts.map(({ command }) => "> " + command).join("\n"),
  };
});

export const RecipeExampleLayer = Layer.mergeAll(
  RecipeResolver.layer,
  BlueprintResolver.layer,
  Planner.layer,
  Finalizer.layer,
).pipe(Layer.provideMerge(OfficialCatalogLayer));

export const recipeExamples = Effect.forEach(examples, preview).pipe(
  Effect.scoped,
);

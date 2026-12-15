import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";
import {
  database,
  deployment,
  workerTracingGuide,
  workspaceGuide,
  workspaceGuideSection,
} from "../workspaceGuides";
import * as Worker from "./cloudflare-worker";
import * as Config from "./config";
import * as WorkerClients from "./worker-http-client";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const workspace = Targets.Workspace.named("root");

const workerD1Guide = workspaceGuide(
  database,
  "worker-d1",
  "Worker D1 Guide",
  "./alchemy/cloudflare-worker/database.md",
);

const workerDeploymentGuide = workspaceGuide(
  deployment,
  "alchemy-worker",
  "Worker Deployment Guide",
  "./alchemy/cloudflare-worker/deploying.md",
);

const websiteDeploymentGuide = workspaceGuide(
  deployment,
  "alchemy-website",
  "Website Deployment Guide",
  "./alchemy/website/deploying.md",
);

const website = Catalog.requiresModule(WorkerClients.FoldkitWorkerApi, {
  on: Targets.Foldkit.named("web"),
  role: "website",
});

const WorkerD1Guide = Catalog.module(workerD1Guide.id, workerD1Guide.options);

const WorkerDeploymentGuide = Catalog.module(
  workerDeploymentGuide.id,
  workerDeploymentGuide.options,
);

const WebsiteDeploymentGuide = Catalog.module(
  websiteDeploymentGuide.id,
  websiteDeploymentGuide.options,
);

const WorkerTracingGuide = Catalog.module(
  workerTracingGuide.id,
  workerTracingGuide.options,
);

const Cloudflare = Catalog.module("alchemy-cloudflare", {
  title: "Alchemy Cloudflare Setup",
  description: "Editable root Stack and Cloudflare deployment commands",
  on: [workspace],
  supportedRuntimes: ["bun", "node"],
  categories: ["deployment"],
  contributions: [
    workspaceGuideSection(
      deployment,
      "alchemy-cloudflare",
      "./alchemy/workspace/deploying.md",
    ),
    Catalog.copy(
      "templates/alchemy/workspace/alchemy.run.ts",
      Catalog.targetPath("alchemy.run.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/alchemy/workspace/tsconfig.infra.json",
      Catalog.targetPath("tsconfig.infra.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/alchemy/workspace/_gitignore",
      Catalog.targetPath(".alchemy/.gitignore"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.devDependency("alchemy", "2.0.0-beta.87"),
    pkg.devDependency("@alchemy.run/cloudflare", "2.0.0-beta.87"),
    pkg.devDependency("@alchemy.run/frontend-frameworks", "2.0.0-beta.87"),
    pkg.devDependency("effect", EFFECT_VERSION),
    pkg.devDependency(
      "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}",
      EFFECT_VERSION,
    ),
    pkg.devDependency("@types/node", "^26.6.6"),
    pkg.script("infra:check", "tsc -p tsconfig.infra.json --noEmit"),
    ...["plan", "dev", "deploy", "destroy"].map((command) =>
      pkg.script(`infra:${command}`, `alchemy ${command} --stage dev`),
    ),
  ],
  nextSteps: [`Read .docs/${deployment.path} in the workspace root.`],
});

const root = Catalog.requiresModule(Cloudflare, {
  on: workspace,
});

const websiteDeployment = (kind: "client-foldkit" | "client-react") =>
  Catalog.module(`alchemy-${kind}-website`, {
    title: "Alchemy Website Deployment",
    description:
      "Cloudflare Website declaration with application environment inputs",
    on: [kind],
    supportedRuntimes: ["bun", "node"],
    dependencies: [root, websiteDeploymentGuide.dependency],
    contributions: [
      ...(kind === "client-foldkit"
        ? [pkg.export("./alchemy", "./alchemy.ts")]
        : []),
      Catalog.copy(
        `templates/alchemy/${kind}/alchemy.ts`,
        Catalog.targetPath("alchemy.ts"),
        {
          conflictOnModify: true,
        },
      ),
    ],
  });

const FoldkitWebsite = websiteDeployment("client-foldkit");

const ReactWebsite = websiteDeployment("client-react");

const WorkerDeployment = Catalog.module("alchemy-worker-deployment", {
  title: "Alchemy Worker Deployment",
  description: "Deploy the target's Effect HTTP API through Cloudflare",
  on: [Targets.CloudflareWorker],
  supportedRuntimes: ["bun", "node"],
  dependencies: [root, workerDeploymentGuide.dependency],
  contributions: [
    pkg.dependency("alchemy", "2.0.0-beta.87"),
    pkg.export("./alchemy", "./alchemy.ts"),
    Catalog.copy(
      "templates/alchemy/cloudflare-worker/alchemy.ts",
      Catalog.targetPath("alchemy.ts"),
      {
        conflictOnModify: true,
      },
    ),
  ],
});

const api = Catalog.requiresModule(WorkerDeployment, {
  on: Targets.CloudflareWorker.named("api"),
  role: "api",
});

const CafeStarter = Catalog.module("workspace-alchemy-cafe", {
  title: "CAFE Starter",
  description:
    "Connect a Foldkit Website and typed Effect API on Cloudflare with Alchemy",
  on: [workspace],
  supportedRuntimes: ["bun", "node"],
  categories: ["deployment", "preset"],
  dependencies: [
    website,
    Catalog.requiresModule(FoldkitWebsite, {
      on: Targets.Foldkit.named("web"),
      role: "website",
    }),
    Catalog.requiresModule(Config.VitePreset, {
      on: Targets.Foldkit.named("web"),
      role: "website",
    }),
    api,
    Catalog.requiresModule(Worker.WorkerHttp, {
      on: Targets.CloudflareWorker.named("api"),
      role: "api",
    }),
  ],
  contributions: [
    workspaceGuideSection(deployment, "cafe", "./alchemy/workspace/cafe.md"),
    pkg.devDependency(website.packageName, Catalog.workspaceDependency),
    pkg.devDependency(api.packageName, Catalog.workspaceDependency),
  ],
});

const WorkerTracing = Catalog.module("alchemy-worker-tracing", {
  title: "Worker Tracing",
  description:
    "Mirror the Worker's Effect spans into Cloudflare Workers Observability traces",
  on: [Targets.CloudflareWorker],
  supportedRuntimes: ["bun", "node"],
  dependencies: [
    workerTracingGuide.dependency,
    Catalog.requiresModule(WorkerDeployment),
  ],
  contributions: [
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("alchemy.ts"),
      targetVariable: "WorkerBindings",
      functionName: "Layer.mergeAll",
      argument: "Cloudflare.Telemetry()",
      import: {
        moduleSpecifier: "@alchemy.run/cloudflare",
        namespaceImport: "Cloudflare",
      },
    },
  ],
  nextSteps: [
    "Worker Tracing turns on Cloudflare Workers traces and logs when the Worker deploys. Each request's Effect spans appear in its trace under Workers Observability. Cloudflare's default head sampling applies. To keep 10% of requests, leave `Cloudflare.Telemetry()` as generated and add `observability: { enabled: true, traces: { enabled: true, headSamplingRate: 0.1 } }` to the Worker's props in alchemy.ts.",
  ],
});

const WorkerD1 = Catalog.module("alchemy-worker-d1", {
  title: "D1 Database",
  description:
    "Worker-owned Cloudflare D1 database with Alchemy migrations and an example query",
  on: [Targets.CloudflareWorker],
  supportedRuntimes: ["bun", "node"],
  dependencies: [
    workerD1Guide.dependency,
    Catalog.requiresModule(WorkerDeployment),
  ],
  contributions: [
    pkg.dependency("@alchemy.run/cloudflare", "2.0.0-beta.87"),
    Catalog.copy(
      "templates/alchemy/cloudflare-worker/src/Database.ts",
      Catalog.targetPath("src/Database.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/alchemy/cloudflare-worker/migrations/0001_create_db_health.sql",
      Catalog.targetPath("migrations/0001_create_db_health.sql"),
      {
        conflictOnModify: true,
      },
    ),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("alchemy.ts"),
      targetVariable: "WorkerBindings",
      functionName: "Layer.mergeAll",
      argument: "Cloudflare.D1.QueryDatabaseBinding",
      import: {
        moduleSpecifier: "@alchemy.run/cloudflare",
        namespaceImport: "Cloudflare",
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("alchemy.ts"), {
      into: "WorkerRoutes",
      from: "./src/Database",
      name: "DatabaseRoutes",
    }),
  ],
  nextSteps: [
    "D1 Database: Alchemy creates the database and applies `{{stack:targetPath}}/migrations/*.sql` in order on `infra:dev` and `infra:deploy`, so add a new file for each schema change. `GET /db/health` on the Worker reads the row the first migration writes.",
  ],
});

export const alchemyModules = Effect.gen(function* () {
  yield* WorkerD1Guide;
  yield* WorkerDeploymentGuide;
  yield* WebsiteDeploymentGuide;
  yield* WorkerTracingGuide;
  yield* Cloudflare;
  yield* CafeStarter;
  yield* WorkerDeployment;
  yield* WorkerTracing;
  yield* WorkerD1;
  yield* FoldkitWebsite;
  yield* ReactWebsite;
});

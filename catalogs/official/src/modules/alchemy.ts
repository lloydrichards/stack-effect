import {
  type ContributionInput,
  defineModules,
} from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { EFFECT_VERSION } from "../dependencies";
import {
  database,
  deployment,
  workerTracingGuide,
  workspaceGuide,
  workspaceGuideSection,
} from "../workspaceGuides";

const template = templates(
  new URL("../../templates/alchemy/", import.meta.url),
);

const workspace = { kind: "workspace", name: "root" };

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

const file = (path: string, source: string): ContributionInput => ({
  _tag: "file",
  path,
  contents: template(source),
  conflictOnModify: true,
});

const entry = (
  field: "scripts" | "devDependencies" | "dependencies" | "exports",
  name: string,
  value: string,
): ContributionInput => ({
  _tag: "pkg-json-entry",
  path: "{{stack:targetPath}}/package.json",
  field,
  name,
  value,
});

const root = {
  _tag: "required-module" as const,
  target: workspace,
  moduleId: "alchemy-cloudflare",
};

export const alchemyModules = defineModules(import.meta.url, [
  workerD1Guide.module,
  workerDeploymentGuide.module,
  websiteDeploymentGuide.module,
  workerTracingGuide.module,
  {
    id: "alchemy-cloudflare",
    title: "Alchemy Cloudflare Setup",
    description: "Editable root Stack and Cloudflare deployment commands",
    supportedOn: [{ _tag: "identity", identity: workspace }],
    supportedRuntimes: ["bun", "node"],
    categories: ["deployment"],
    dependencies: [],
    contributions: [
      workspaceGuideSection(
        deployment,
        "alchemy-cloudflare",
        "./alchemy/workspace/deploying.md",
      ),
      file("{{stack:targetPath}}/alchemy.run.ts", "./workspace/alchemy.run.ts"),
      file(
        "{{stack:targetPath}}/tsconfig.infra.json",
        "./workspace/tsconfig.infra.json",
      ),
      file(
        "{{stack:targetPath}}/.alchemy/.gitignore",
        "./workspace/_gitignore",
      ),
      entry("devDependencies", "alchemy", "2.0.0-beta.87"),
      entry("devDependencies", "@alchemy.run/cloudflare", "2.0.0-beta.87"),
      entry(
        "devDependencies",
        "@alchemy.run/frontend-frameworks",
        "2.0.0-beta.87",
      ),
      entry("devDependencies", "effect", EFFECT_VERSION),
      entry(
        "devDependencies",
        "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}",
        EFFECT_VERSION,
      ),
      entry("devDependencies", "@types/node", "^26.6.6"),
      entry("scripts", "infra:check", "tsc -p tsconfig.infra.json --noEmit"),
      ...["plan", "dev", "deploy", "destroy"].map((command) =>
        entry("scripts", `infra:${command}`, `alchemy ${command} --stage dev`),
      ),
    ],
    nextSteps: [`Read .docs/${deployment.path} in the workspace root.`],
  },
  {
    id: "workspace-alchemy-cafe",
    title: "CAFE Starter",
    description:
      "Connect a Foldkit Website and typed Effect API on Cloudflare with Alchemy",
    supportedOn: [{ _tag: "identity", identity: workspace }],
    supportedRuntimes: ["bun", "node"],
    categories: ["deployment", "preset"],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "client-foldkit", name: "web" },
        role: "website",
        moduleId: "client-foldkit-http-api-worker",
      },
      {
        _tag: "required-module",
        target: { kind: "client-foldkit", name: "web" },
        role: "website",
        moduleId: "alchemy-client-foldkit-website",
      },
      {
        _tag: "required-module",
        target: { kind: "client-foldkit", name: "web" },
        role: "website",
        moduleId: "config-typescript-vite",
      },
      {
        _tag: "required-module",
        target: { kind: "cloudflare-worker", name: "api" },
        role: "api",
        moduleId: "alchemy-worker-deployment",
      },
      {
        _tag: "required-module",
        target: { kind: "cloudflare-worker", name: "api" },
        role: "api",
        moduleId: "cloudflare-worker-http",
      },
    ],
    contributions: [
      workspaceGuideSection(deployment, "cafe", "./alchemy/workspace/cafe.md"),
      entry(
        "devDependencies",
        "{{stack:dependencyPackage=workspace-alchemy-cafe/website}}",
        "{{stack:workspaceDependency}}",
      ),
      entry(
        "devDependencies",
        "{{stack:dependencyPackage=workspace-alchemy-cafe/api}}",
        "{{stack:workspaceDependency}}",
      ),
    ],
  },
  {
    id: "alchemy-worker-deployment",
    title: "Alchemy Worker Deployment",
    description: "Deploy the target's Effect HTTP API through Cloudflare",
    supportedOn: [{ _tag: "kind", kind: "cloudflare-worker" }],
    supportedRuntimes: ["bun", "node"],
    dependencies: [root, workerDeploymentGuide.dependency],
    contributions: [
      entry("dependencies", "alchemy", "2.0.0-beta.87"),
      entry("exports", "./alchemy", "./alchemy.ts"),
      file("{{stack:targetPath}}/alchemy.ts", "./cloudflare-worker/alchemy.ts"),
    ],
  },
  {
    id: "alchemy-worker-tracing",
    title: "Worker Tracing",
    description:
      "Mirror the Worker's Effect spans into Cloudflare Workers Observability traces",
    supportedOn: [{ _tag: "kind", kind: "cloudflare-worker" }],
    supportedRuntimes: ["bun", "node"],
    dependencies: [
      workerTracingGuide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "alchemy-worker-deployment",
      },
    ],
    contributions: [
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/alchemy.ts",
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
  },
  {
    id: "alchemy-worker-d1",
    title: "D1 Database",
    description:
      "Worker-owned Cloudflare D1 database with Alchemy migrations and an example query",
    supportedOn: [{ _tag: "kind", kind: "cloudflare-worker" }],
    supportedRuntimes: ["bun", "node"],
    dependencies: [
      workerD1Guide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "alchemy-worker-deployment",
      },
    ],
    contributions: [
      entry("dependencies", "@alchemy.run/cloudflare", "2.0.0-beta.87"),
      file(
        "{{stack:targetPath}}/src/Database.ts",
        "./cloudflare-worker/src/Database.ts",
      ),
      file(
        "{{stack:targetPath}}/migrations/0001_create_db_health.sql",
        "./cloudflare-worker/migrations/0001_create_db_health.sql",
      ),
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/alchemy.ts",
        targetVariable: "WorkerBindings",
        functionName: "Layer.mergeAll",
        argument: "Cloudflare.D1.QueryDatabaseBinding",
        import: {
          moduleSpecifier: "@alchemy.run/cloudflare",
          namespaceImport: "Cloudflare",
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/alchemy.ts",
        targetVariable: "WorkerRoutes",
        functionName: "Layer.mergeAll",
        argument: "DatabaseRoutes",
        import: {
          moduleSpecifier: "./src/Database",
          namedImports: ["DatabaseRoutes"],
        },
      },
    ],
    nextSteps: [
      "D1 Database: Alchemy creates the database and applies `{{stack:targetPath}}/migrations/*.sql` in order on `infra:dev` and `infra:deploy`, so add a new file for each schema change. `GET /db/health` on the Worker reads the row the first migration writes.",
    ],
  },
  ...(["client-foldkit", "client-react"] as const).map((kind) => ({
    id: `alchemy-${kind}-website`,
    title: "Alchemy Website Deployment",
    description:
      "Cloudflare Website declaration with application environment inputs",
    supportedOn: [{ _tag: "kind" as const, kind }],
    supportedRuntimes: ["bun" as const, "node" as const],
    dependencies: [root, websiteDeploymentGuide.dependency],
    contributions: [
      ...(kind === "client-foldkit"
        ? [entry("exports", "./alchemy", "./alchemy.ts")]
        : []),
      file("{{stack:targetPath}}/alchemy.ts", `./${kind}/alchemy.ts`),
    ],
  })),
]);

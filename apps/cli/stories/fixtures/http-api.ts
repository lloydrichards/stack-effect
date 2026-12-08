import {
  Blueprint,
  BlueprintNode,
  makeBlueprintEdge,
  toAttachedModuleNodeId,
} from "@repo/domain/Blueprint";
import { ModuleId, TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import {
  type CompositionOperation,
  Plan,
  PlanBaselinePath,
  PlanConflict,
  PlanOutcome,
  RepositoryPath,
} from "@repo/domain/Plan";

const api = new TargetIdentity({
  kind: TargetKind.make("server"),
  name: "api",
});

const domain = new TargetIdentity({
  kind: TargetKind.make("package"),
  name: "domain",
});

const apiModule = ModuleId.make("server-http-api");
const domainModule = ModuleId.make("domain-api-contracts");
const apiModuleNode = toAttachedModuleNodeId(api.toKey(), apiModule);
const domainModuleNode = toAttachedModuleNodeId(domain.toKey(), domainModule);

export const httpApiBlueprint = new Blueprint({
  nodes: [
    BlueprintNode.cases.target.make({ id: api.toKey(), identity: api }),
    BlueprintNode.cases.target.make({ id: domain.toKey(), identity: domain }),
    BlueprintNode.cases["attached-module"].make({
      id: apiModuleNode,
      targetId: api.toKey(),
      moduleId: apiModule,
    }),
    BlueprintNode.cases["attached-module"].make({
      id: domainModuleNode,
      targetId: domain.toKey(),
      moduleId: domainModule,
    }),
  ],
  edges: [
    makeBlueprintEdge("owns-module", api.toKey(), apiModuleNode),
    makeBlueprintEdge("owns-module", domain.toKey(), domainModuleNode),
    makeBlueprintEdge("required-target", apiModuleNode, domain.toKey()),
    makeBlueprintEdge("required-module", apiModuleNode, domainModuleNode),
  ],
}).toSorted();

export const healthPath = RepositoryPath.make("apps/api/src/api/Health.ts");
export const manifestPath = RepositoryPath.make("apps/api/package.json");

const documentedApiPath = RepositoryPath.make(
  "apps/api/src/api/DocumentedApi.ts",
);

export const healthContents = `import { Api } from "@repo/domain/Api";
import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

export const HealthHandlers = HttpApiBuilder.group(Api, "health", (handlers) =>
  handlers.handle("get", () => Effect.succeed("Hello Effect!")),
);
`;

const documentedApiContents = `import { HealthGroup, HelloGroup } from "@repo/domain/Api";
import { HttpApi } from "effect/http-api";

const ServerApi = HttpApi.make("Api");
export const DocumentedApi = ServerApi.add(HealthGroup, HelloGroup);
`;

const sharedBaseline = [
  PlanBaselinePath.cases.missing.make({ path: healthPath }),
  PlanBaselinePath.cases.file.make({
    path: documentedApiPath,
    sha256: "191975cd1834e6b8b3457368168b2fca19a688d449b23d6a69499ab1e94cc4c7",
  }),
];

const sharedOutcomes = [
  PlanOutcome.cases.complete.make({
    path: healthPath,
    classification: "create",
    contents: healthContents,
  }),
  PlanOutcome.cases.complete.make({
    path: documentedApiPath,
    classification: "unchanged",
    contents: documentedApiContents,
  }),
];

const addDomainDependency = {
  _tag: "json-pkg-deps",
  fileType: "json",
  section: "dependencies",
  entries: [{ name: "@repo/domain", value: "workspace:*" }],
} satisfies Extract<CompositionOperation, { _tag: "json-pkg-deps" }>;

export const httpApiPlan = new Plan({
  baseline: {
    root: "/projects/my-app",
    paths: [
      ...sharedBaseline,
      PlanBaselinePath.cases.file.make({
        path: manifestPath,
        sha256:
          "ae651525ab91e3cccb78c26696f8d0f8a9c19feea5fd253d4111a7bd92fe3cfc",
      }),
    ],
  },
  outcomes: [
    ...sharedOutcomes,
    PlanOutcome.cases.composed.make({
      path: manifestPath,
      classification: "modify",
      seedContents: '{"name":"@repo/api","dependencies":{"effect":"4.2.0"}}',
      operations: [addDomainDependency],
    }),
  ],
  conflicts: [],
}).toSorted();

export const dependencyConflictPlan = new Plan({
  baseline: {
    root: "/projects/my-app",
    paths: [
      ...sharedBaseline,
      PlanBaselinePath.cases.file.make({
        path: manifestPath,
        sha256:
          "6794624c8a809108e5d0246f5418b5864586ae0d92882fcef490ac84df832003",
      }),
    ],
  },
  outcomes: [
    ...sharedOutcomes,
    PlanOutcome.cases.composed.make({
      path: manifestPath,
      classification: "conflict",
      seedContents:
        '{"name":"@repo/api","dependencies":{"effect":"4.2.0","@repo/domain":"1.0.0"}}',
      operations: [addDomainDependency],
    }),
  ],
  conflicts: [
    PlanConflict.cases.dependencies.make({
      path: manifestPath,
      section: "dependencies",
      name: "@repo/domain",
      currentVersion: "1.0.0",
      requiredVersion: "workspace:*",
      contributors: [{ targetKey: api.toKey(), moduleId: apiModule }],
    }),
  ],
}).toSorted();

export const fileOverride = {
  path: documentedApiPath,
  current: documentedApiContents,
  overridden: documentedApiContents.replace(
    "HealthGroup, HelloGroup);",
    "HealthGroup);",
  ),
};

export const fileOverridePlan = new Plan({
  baseline: httpApiPlan.baseline,
  outcomes: [
    ...httpApiPlan.outcomes.filter(
      (outcome) => outcome.path !== fileOverride.path,
    ),
    PlanOutcome.cases.complete.make({
      path: fileOverride.path,
      classification: "conflict",
      contents: fileOverride.overridden,
    }),
  ],
  conflicts: [
    PlanConflict.cases.completeFile.make({
      path: fileOverride.path,
      contributors: [{ targetKey: api.toKey(), moduleId: apiModule }],
    }),
  ],
}).toSorted();

import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const githubGuide = labsGuideSection(
  "webhooks",
  "github-issue-label",
  "GitHub Webhook Guide",
  template("./server-github-issue-label/webhooks.md"),
);

const domain = { kind: "package", name: "domain" };

const httpApi = {
  _tag: "required-module",
  target: "self",
  moduleId: "server-http-api",
} as const;

const files = (moduleId: string, paths: ReadonlyArray<string>) =>
  paths.map((path) => ({
    _tag: "file" as const,
    path: `{{stack:targetPath}}/${path}`,
    contents: template(`./${moduleId}/${path}`),
  }));

const serverLayer = (
  targetVariable: "AllRouters" | "RouterDependencies",
  argument: string,
  moduleSpecifier: string,
  importName = argument,
) => ({
  _tag: "ts-call-arg" as const,
  path: "{{stack:targetPath}}/src/index.ts",
  targetVariable,
  functionName: "Layer.mergeAll",
  argument,
  import: { moduleSpecifier, namedImports: [importName] },
});

const githubEffectApis = workspaceEffectApis(
  "server-github-issue-label",
  "GitHub Label Effect APIs",
  [
    "effect/ByteSize",
    "effect/crypto/Mac",
    "effect/http/HttpServerRequest",
    "effect/http/HttpServerResponse",
  ],
);

export const githubIssueWebhook = defineModules(import.meta.url, [
  githubEffectApis.module,
  githubGuide.module,
  {
    id: "domain-github-issue-webhook",
    title: "GitHub Issue Webhook Contracts",
    description: "GitHub issue delivery and label decision contracts",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [],
    contributions: [
      ...files("domain-github-issue-webhook", ["src/GitHubIssueEvent.ts"]),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./GitHubIssueEvent",
        value: "./src/GitHubIssueEvent.ts",
      },
    ],
  },
  {
    id: "server-github-issue-label",
    title: "GitHub Issue Label Webhook",
    description:
      "Verify a signed issue delivery and apply one allowlisted label through an injected client",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      githubEffectApis.dependency,
      githubGuide.dependency,
      httpApi,
      {
        _tag: "required-module",
        target: domain,
        moduleId: "domain-github-issue-webhook",
      },
    ],
    contributions: [
      envExample("GITHUB_WEBHOOK_SECRET", {
        group: "GitHub",
        value: "<SECRET-KEY>",
      }),
      ...files("server-github-issue-label", [
        "src/webhooks/github.ts",
        "src/webhooks/issue-label.ts",
        "src/fixtures/github-issue.ts",
      ]),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "fixture:github",
        value:
          "{{stack:#if runtime=bun}}bun{{stack:/if}}{{stack:#if runtime=node}}tsx{{stack:/if}}{{stack:#if runtime=deno}}deno run{{stack:/if}} src/fixtures/github-issue.ts",
      },
      serverLayer("AllRouters", "GitHubIssueWebhook", "./webhooks/github"),
      serverLayer(
        "RouterDependencies",
        "GitHubLabels.layer",
        "./webhooks/issue-label",
        "GitHubLabels",
      ),
    ],
  },
]);

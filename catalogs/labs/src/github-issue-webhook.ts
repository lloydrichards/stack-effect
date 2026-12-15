import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const githubGuide = labsGuideSection(
  "webhooks",
  "github-issue-label",
  "GitHub Webhook Guide",
  Catalog.template("templates/server-github-issue-label/webhooks.md"),
);

const domain = Official.target("package").named("domain");

const githubEffectApis = workspaceEffectApis(
  "server-github-issue-label",
  "GitHub Label Effect APIs",
  [
    "effect/ByteSize",
    "effect/crypto/Mac",
    "effect/http/HttpServerRequest",
    "effect/http/HttpServerResponse",
  ],
  Official.target("workspace"),
);

const GithubEffectApis = Catalog.module(
  githubEffectApis.id,
  githubEffectApis.options,
);

const GithubGuide = Catalog.module(githubGuide.id, githubGuide.options);

const GitHubContracts = Catalog.module("domain-github-issue-webhook", {
  title: "GitHub Issue Webhook Contracts",
  description: "GitHub issue delivery and label decision contracts",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: [
    Catalog.copy(
      "templates/domain-github-issue-webhook/src/GitHubIssueEvent.ts",
      Catalog.targetPath("src/GitHubIssueEvent.ts"),
    ),
    pkg.export("./GitHubIssueEvent", "./src/GitHubIssueEvent.ts"),
  ],
});

const GitHubWebhook = Catalog.module("server-github-issue-label", {
  title: "GitHub Issue Label Webhook",
  description:
    "Verify a signed issue delivery and apply one allowlisted label through an injected client",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("server")],
  dependencies: [
    githubEffectApis.dependency,
    githubGuide.dependency,
    Catalog.requiresModule(Official.module("server-http-api")),
    Catalog.requiresModule(GitHubContracts, { on: domain }),
  ],
  contributions: [
    Catalog.envExample("GITHUB_WEBHOOK_SECRET", {
      group: "GitHub",
      value: "<SECRET-KEY>",
    }),
    ...[
      "src/webhooks/github.ts",
      "src/webhooks/issue-label.ts",
      "src/fixtures/github-issue.ts",
    ].map((file) =>
      Catalog.copy(
        `templates/server-github-issue-label/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    pkg.script(
      "fixture:github",
      "{{stack:#if runtime=bun}}bun{{stack:/if}}{{stack:#if runtime=node}}tsx{{stack:/if}}{{stack:#if runtime=deno}}deno run{{stack:/if}} src/fixtures/github-issue.ts",
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./webhooks/github",
      name: "GitHubIssueWebhook",
    }),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
      targetVariable: "RouterDependencies",
      functionName: "Layer.mergeAll",
      argument: "GitHubLabels.layer",
      import: {
        moduleSpecifier: "./webhooks/issue-label",
        namedImports: ["GitHubLabels"],
      },
    },
  ],
});

export const githubIssueWebhook = Effect.gen(function* () {
  yield* GithubEffectApis;
  yield* GithubGuide;
  yield* GitHubContracts;
  yield* GitHubWebhook;
});

import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const slackGuide = labsGuideSection(
  "webhooks",
  "slack-bot",
  "Slack Webhook Guide",
  template("./server-slack-bot/webhooks.md"),
);

const chatBot = { kind: "package", name: "chat-bot" };

const chatBotEffectApis = workspaceEffectApis(
  "package-chat-bot",
  "Chat Bot Effect APIs",
  ["effect/chat/Chat", "effect/chat/ChatMessage", "effect/chat/ChatThread"],
);

const slackEffectApis = workspaceEffectApis(
  "server-slack-bot",
  "Slack Effect APIs",
  [
    "@effect/chat-slack/SlackChat",
    "effect/chat/Chat",
    "effect/chat/ChatHandler",
    "effect/chat/ChatMessage",
    "effect/crypto/Mac",
  ],
);

export const slackBot = defineModules(import.meta.url, [
  chatBotEffectApis.module,
  slackEffectApis.module,
  slackGuide.module,
  {
    id: "package-chat-bot",
    title: "Chat Bot",
    description: "Bot replies shared by messaging integrations",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: chatBot }],
    dependencies: [chatBotEffectApis.dependency],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Bot.ts",
        contents: template("./package-chat-bot/src/Bot.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Bot",
        value: "./src/Bot.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
    ],
  },
  {
    id: "server-slack-bot",
    title: "Slack Integration",
    description: "Connect the Chat Bot to Slack’s Events API",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      slackEffectApis.dependency,
      slackGuide.dependency,
      {
        _tag: "required-module",
        target: chatBot,
        moduleId: "package-chat-bot",
      },
    ],
    contributions: [
      envExample("SLACK_BOT_ENABLED", {
        group: "Slack",
        comment: "Set the Slack credentials before enabling the bot.",
        value: "false",
      }),
      envExample("SLACK_APP_ID", {
        group: "Slack",
        value: "<SLACK-APP-ID>",
      }),
      envExample("SLACK_TEAM_ID", {
        group: "Slack",
        value: "<SLACK-TEAM-ID>",
      }),
      envExample("SLACK_BOT_TOKEN", {
        group: "Slack",
        value: "<SECRET-KEY>",
      }),
      envExample("SLACK_SIGNING_SECRET", {
        group: "Slack",
        value: "<SECRET-KEY>",
      }),
      ...["src/webhooks/slack.ts", "slack-app.yml"].map((path) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${path}`,
        contents: template(`./server-slack-bot/${path}`),
      })),
      ...["effect", "@effect/chat-slack"].map((name) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies" as const,
        name,
        value: EFFECT_VERSION,
      })),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/chat-bot",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "AllRouters",
        functionName: "Layer.mergeAll",
        argument: "SlackBotRoutes",
        import: {
          moduleSpecifier: "./webhooks/slack",
          namedImports: ["SlackBotRoutes"],
        },
      },
    ],
  },
]);

import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const slackGuide = labsGuideSection(
  "webhooks",
  "slack-bot",
  "Slack Webhook Guide",
  Catalog.template("templates/server-slack-bot/webhooks.md"),
);

const chatBot = Official.target("package").named("chat-bot");

const chatBotEffectApis = workspaceEffectApis(
  "package-chat-bot",
  "Chat Bot Effect APIs",
  ["effect/chat/Chat", "effect/chat/ChatMessage", "effect/chat/ChatThread"],
  Official.target("workspace"),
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
  Official.target("workspace"),
);

const ChatBotEffectApis = Catalog.module(
  chatBotEffectApis.id,
  chatBotEffectApis.options,
);

const SlackEffectApis = Catalog.module(
  slackEffectApis.id,
  slackEffectApis.options,
);

const SlackGuide = Catalog.module(slackGuide.id, slackGuide.options);

const ChatBot = Catalog.module("package-chat-bot", {
  title: "Chat Bot",
  description: "Bot replies shared by messaging integrations",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [chatBot],
  dependencies: [chatBotEffectApis.dependency],
  contributions: [
    Catalog.copy(
      "templates/package-chat-bot/src/Bot.ts",
      Catalog.targetPath("src/Bot.ts"),
      { conflictOnModify: true },
    ),
    pkg.export("./Bot", "./src/Bot.ts"),
    pkg.dependency("effect", EFFECT_VERSION),
  ],
});

const SlackBot = Catalog.module("server-slack-bot", {
  title: "Slack Integration",
  description: "Connect the Chat Bot to Slack’s Events API",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("server")],
  dependencies: [
    slackEffectApis.dependency,
    slackGuide.dependency,
    Catalog.requiresModule(ChatBot, { on: chatBot }),
  ],
  contributions: [
    Catalog.envExample("SLACK_BOT_ENABLED", {
      group: "Slack",
      comment: "Set the Slack credentials before enabling the bot.",
      value: "false",
    }),
    Catalog.envExample("SLACK_APP_ID", {
      group: "Slack",
      value: "<SLACK-APP-ID>",
    }),
    Catalog.envExample("SLACK_TEAM_ID", {
      group: "Slack",
      value: "<SLACK-TEAM-ID>",
    }),
    Catalog.envExample("SLACK_BOT_TOKEN", {
      group: "Slack",
      value: "<SECRET-KEY>",
    }),
    Catalog.envExample("SLACK_SIGNING_SECRET", {
      group: "Slack",
      value: "<SECRET-KEY>",
    }),
    ...["src/webhooks/slack.ts", "slack-app.yml"].map((path) =>
      Catalog.copy(
        `templates/server-slack-bot/${path}`,
        Catalog.targetPath(path),
      ),
    ),
    ...["effect", "@effect/chat-slack"].map((name) =>
      pkg.dependency(name, EFFECT_VERSION),
    ),
    pkg.dependency("@repo/chat-bot", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./webhooks/slack",
      name: "SlackBotRoutes",
    }),
  ],
});

export const slackBot = Effect.gen(function* () {
  yield* ChatBotEffectApis;
  yield* SlackEffectApis;
  yield* SlackGuide;
  yield* ChatBot;
  yield* SlackBot;
});

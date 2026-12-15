import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { labsGuideSection } from "./workspaceGuides";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const discordGuide = labsGuideSection(
  "webhooks",
  "discord-interactions",
  "Discord Webhook Guide",
  Catalog.template("templates/server-discord-interactions/webhooks.md"),
);

const domain = Official.target("package").named("domain");

const discordEffectApis = workspaceEffectApis(
  "server-discord-interactions",
  "Discord Effect APIs",
  [
    "effect/ByteSize",
    "effect/crypto/Signature",
    "effect/http/HttpServerRequest",
    "effect/http/HttpServerResponse",
  ],
  Official.target("workspace"),
);

const DiscordEffectApis = Catalog.module(
  discordEffectApis.id,
  discordEffectApis.options,
);

const DiscordGuide = Catalog.module(discordGuide.id, discordGuide.options);

const DiscordContracts = Catalog.module("domain-discord-interactions", {
  title: "Discord Interaction Contracts",
  description: "Discord PING and PONG contracts",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [domain],
  contributions: [
    Catalog.copy(
      "templates/domain-discord-interactions/src/DiscordInteraction.ts",
      Catalog.targetPath("src/DiscordInteraction.ts"),
    ),
    pkg.export("./DiscordInteraction", "./src/DiscordInteraction.ts"),
  ],
});

const DiscordWebhook = Catalog.module("server-discord-interactions", {
  title: "Discord Interaction Webhook",
  description: "Verify a signed Discord interaction and answer a protocol PING",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Official.target("server")],
  dependencies: [
    discordEffectApis.dependency,
    discordGuide.dependency,
    Catalog.requiresModule(Official.module("server-http-api")),
    Catalog.requiresModule(DiscordContracts, { on: domain }),
  ],
  contributions: [
    Catalog.envExample("DISCORD_PUBLIC_KEY", {
      group: "Discord",
      value: "<DISCORD-PUBLIC-KEY>",
    }),
    ...["src/webhooks/discord.ts", "src/fixtures/discord-ping.ts"].map((file) =>
      Catalog.copy(
        `templates/server-discord-interactions/${file}`,
        Catalog.targetPath(file),
      ),
    ),
    pkg.script(
      "fixture:discord",
      "{{stack:#if runtime=bun}}bun{{stack:/if}}{{stack:#if runtime=node}}tsx{{stack:/if}}{{stack:#if runtime=deno}}deno run{{stack:/if}} src/fixtures/discord-ping.ts",
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "AllRouters",
      from: "./webhooks/discord",
      name: "DiscordInteractions",
    }),
  ],
});

export const discordInteractions = Effect.gen(function* () {
  yield* DiscordEffectApis;
  yield* DiscordGuide;
  yield* DiscordContracts;
  yield* DiscordWebhook;
});

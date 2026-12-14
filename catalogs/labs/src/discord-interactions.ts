import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { labsGuideSection } from "./workspaceGuides";

const template = templates(new URL("../templates/", import.meta.url));

const discordGuide = labsGuideSection(
  "webhooks",
  "discord-interactions",
  "Discord Webhook Guide",
  template("./server-discord-interactions/webhooks.md"),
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
  targetVariable: "AllRouters",
  argument: string,
  moduleSpecifier: string,
) => ({
  _tag: "ts-call-arg" as const,
  path: "{{stack:targetPath}}/src/index.ts",
  targetVariable,
  functionName: "Layer.mergeAll",
  argument,
  import: { moduleSpecifier, namedImports: [argument] },
});

const discordEffectApis = workspaceEffectApis(
  "server-discord-interactions",
  "Discord Effect APIs",
  [
    "effect/ByteSize",
    "effect/crypto/Signature",
    "effect/http/HttpServerRequest",
    "effect/http/HttpServerResponse",
  ],
);

export const discordInteractions = defineModules(import.meta.url, [
  discordEffectApis.module,
  discordGuide.module,
  {
    id: "domain-discord-interactions",
    title: "Discord Interaction Contracts",
    description: "Discord PING and PONG contracts",
    visibility: "internal",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "identity", identity: domain }],
    dependencies: [],
    contributions: [
      ...files("domain-discord-interactions", ["src/DiscordInteraction.ts"]),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./DiscordInteraction",
        value: "./src/DiscordInteraction.ts",
      },
    ],
  },
  {
    id: "server-discord-interactions",
    title: "Discord Interaction Webhook",
    description:
      "Verify a signed Discord interaction and answer a protocol PING",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: "server" }],
    dependencies: [
      discordEffectApis.dependency,
      discordGuide.dependency,
      httpApi,
      {
        _tag: "required-module",
        target: domain,
        moduleId: "domain-discord-interactions",
      },
    ],
    contributions: [
      envExample("DISCORD_PUBLIC_KEY", {
        group: "Discord",
        value: "<DISCORD-PUBLIC-KEY>",
      }),
      ...files("server-discord-interactions", [
        "src/webhooks/discord.ts",
        "src/fixtures/discord-ping.ts",
      ]),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "fixture:discord",
        value:
          "{{stack:#if runtime=bun}}bun{{stack:/if}}{{stack:#if runtime=node}}tsx{{stack:/if}}{{stack:#if runtime=deno}}deno run{{stack:/if}} src/fixtures/discord-ping.ts",
      },
      serverLayer("AllRouters", "DiscordInteractions", "./webhooks/discord"),
    ],
  },
]);

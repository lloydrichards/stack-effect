import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { browserChatSource } from "./browser-chat-telemetry";
import { browserPresenceSource } from "./browser-presence-telemetry";
import * as Domain from "./domain";

const pkg = Catalog.packageJson();

const domainTarget = Targets.Package.named("domain");

const updateCaseValue = (
  namespace: string,
  modelField: string,
) => `({ message }) => {
  const [nextChild, cmds] = ${namespace}.update(model.${modelField}, message);

  const commands = Command.mapMessages(cmds, (message) => ${namespace}.GotMessage({ message }));

  return { model: { ...model, ${modelField}: nextChild }, commands };
}`;

// Surface incompatible installed versions in Plan before adding subscription code.
const foldkitSubscriptionDependency = pkg.dependency("foldkit", "0.170.0");

const restFeature = Catalog.typescript(Catalog.targetPath("src/main.ts"), {
  from: "./features/rest",
  namespace: "Rest",
});

export const foldkitHttpApi = {
  provides: ["client-http-api"],
  on: [Targets.Foldkit],
  dependencies: [
    Catalog.requiresModule(Domain.ApiContracts, {
      on: domainTarget,
    }),
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.envExample("VITE_HTTP_API_URL", {
      group: "Client",
      comment: "Defaults to VITE_SERVER_URL.",
    }),
    Catalog.copy(
      "templates/client-foldkit-http-api/src/features/rest.ts",
      Catalog.targetPath("src/features/rest.ts"),
    ),
    pkg.workspace("@repo/domain"),
    restFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "rest",
      value: "Rest.Model",
    }),
    restFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Rest.GotMessage",
    }),
    restFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotRestMessage",
      value: updateCaseValue("Rest", "rest"),
    }),
    restFeature.callArgument({
      target: "init",
      call: "Init.compose",
      argument: `Init.child(Rest, "rest", Rest.GotMessage)`,
    }),
    restFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument: `Rest.view(model.rest, (msg) => Rest.GotMessage({ message: msg }), h)`,
    }),
  ],
} as const;

const Devtools = Catalog.module("client-foldkit-devtools", {
  supportedRuntimes: Catalog.allRuntimes,
  title: "Foldkit DevTools",
  description: "Optional Foldkit runtime devtools for message inspection",
  on: [Targets.Foldkit],
  contributions: [
    Catalog.copy(
      "templates/client-foldkit-devtools/src/devtools.ts",
      Catalog.targetPath("src/devtools.ts"),
    ),
    Catalog.typescript(Catalog.targetPath("src/entry.ts"), {
      from: "./devtools",
      named: ["devTools"],
    }).objectField({
      target: "program",
      call: "Runtime.makeApplication",
      field: "devTools",
      value: "devTools",
    }),
  ],
});

const HttpApi = Catalog.module("client-foldkit-http-api", {
  ...foldkitHttpApi,
  conflictsWith: ["client-foldkit-http-api-worker"],
  supportedRuntimes: Catalog.allRuntimes,
  title: "HTTP API Client",
  description: "REST API client with Command pattern for Foldkit",
  implies: [
    {
      targetKind: "server",
      moduleId: "server-http-api",
    },
  ],
});

const ticksFeature = Catalog.typescript(Catalog.targetPath("src/main.ts"), {
  from: "./features/ticks",
  namespace: "Ticks",
});

const subscriptionOptions = Catalog.typescript(
  Catalog.targetPath("src/main.ts"),
  { from: "effect", named: ["Option"] },
);

const HttpRpc = Catalog.module("client-foldkit-http-rpc", {
  supportedRuntimes: Catalog.allRuntimes,
  title: "HTTP RPC Streaming",
  description: "RPC streaming client with Subscription pattern for Foldkit",
  on: [Targets.Foldkit],
  dependencies: [
    Catalog.requiresModule(Domain.RpcContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: "server",
      moduleId: "server-http-rpc",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.envExample("VITE_RPC_URL", {
      group: "Client",
      comment: "Defaults to VITE_SERVER_URL.",
    }),
    foldkitSubscriptionDependency,
    Catalog.copyAll("templates/client-foldkit-http-rpc"),
    pkg.workspace("@repo/domain"),
    ticksFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "ticks",
      value: "Ticks.Model",
    }),
    ticksFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Ticks.GotMessage",
    }),
    ticksFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotTicksMessage",
      value: updateCaseValue("Ticks", "ticks"),
    }),
    ticksFeature.callArgument({
      target: "init",
      call: "Init.compose",
      argument: `Init.child(Ticks, "ticks", Ticks.GotMessage)`,
    }),
    subscriptionOptions.callArgument({
      target: "subscriptions",
      call: "Subscription.aggregate",
      argument: `Subscription.lift(Ticks.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.ticks),
    toParentMessage: (message) => Ticks.GotMessage({ message }),
  })`,
    }),
    ticksFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument: `Ticks.view(model.ticks, (msg) => Ticks.GotMessage({ message: msg }), h)`,
    }),
  ],
});

const presenceFeature = Catalog.typescript(Catalog.targetPath("src/main.ts"), {
  from: "./features/presence",
  namespace: "Presence",
});

const WsPresence = Catalog.module("client-foldkit-ws-presence", {
  supportedRuntimes: Catalog.allRuntimes,
  title: "WebSocket Presence",
  description: "Real-time presence UI with WebSocket RPC for Foldkit",
  on: [Targets.Foldkit],
  children: [
    {
      moduleId: "client-foldkit-ws-presence-telemetry",
      requirement: "optional",
    },
  ],
  dependencies: [
    Catalog.requiresModule(Domain.WsContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: "server",
      moduleId: "server-ws-presence",
    },
  ],
  contributions: [
    Catalog.envExample("VITE_WS_URL", {
      group: "Client",
      value: "ws://localhost:9000/ws",
    }),
    foldkitSubscriptionDependency,
    Catalog.copy(
      "templates/client-foldkit-ws-presence/src/features/presence.ts",
      Catalog.targetPath("src/features/presence.ts"),
    ),
    browserPresenceSource("client-foldkit", {
      createOnly: true,
    }),
    pkg.workspace("@repo/domain"),
    presenceFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "presence",
      value: "Presence.Model",
    }),
    presenceFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Presence.GotMessage",
    }),
    presenceFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotPresenceMessage",
      value: updateCaseValue("Presence", "presence"),
    }),
    presenceFeature.callArgument({
      target: "init",
      call: "Init.compose",
      argument: `Init.child(Presence, "presence", Presence.GotMessage)`,
    }),
    subscriptionOptions.callArgument({
      target: "subscriptions",
      call: "Subscription.aggregate",
      argument: `Subscription.lift(Presence.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.presence),
    toParentMessage: (message) => Presence.GotMessage({ message }),
  })`,
    }),
    presenceFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument: `Presence.view(model.presence, (msg) => Presence.GotMessage({ message: msg }), h)`,
    }),
  ],
});

const chatFeature = Catalog.typescript(Catalog.targetPath("src/main.ts"), {
  from: "./features/chat",
  namespace: "Chat",
});

const Chat = Catalog.module("client-foldkit-chat", {
  supportedRuntimes: Catalog.allRuntimes,
  title: "AI Chat",
  description: "AI chat UI with streaming and tool calls for Foldkit",
  on: [Targets.Foldkit],
  children: [
    {
      moduleId: "client-foldkit-chat-telemetry",
      requirement: "optional",
    },
  ],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: domainTarget,
    }),
    Catalog.requiresModule(Domain.RpcContracts, {
      on: domainTarget,
    }),
  ],
  implies: [
    {
      targetKind: "server",
      moduleId: "server-chat-rpc",
    },
  ],
  contributions: [
    foldkitSubscriptionDependency,
    browserChatSource("client-foldkit", {
      createOnly: true,
    }),
    Catalog.copy(
      "templates/client-foldkit-chat/src/services/chat-client.ts",
      Catalog.targetPath("src/services/chat-client.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit-http-rpc/src/services/rpc-client.ts",
      Catalog.targetPath("src/services/rpc-client.ts"),
    ),
    pkg.workspace("@repo/domain"),
    chatFeature.objectField({
      target: "Model",
      call: "S.Struct",
      field: "chat",
      value: "Chat.Model",
    }),
    chatFeature.callArgument({
      target: "Message",
      call: "S.Union",
      argument: "Chat.GotMessage",
    }),
    chatFeature.objectField({
      target: "update",
      call: "M.tagsExhaustive",
      field: "GotChatMessage",
      value: updateCaseValue("Chat", "chat"),
    }),
    chatFeature.callArgument({
      target: "init",
      call: "Init.compose",
      argument: `Init.child(Chat, "chat", Chat.GotMessage)`,
    }),
    subscriptionOptions.callArgument({
      target: "subscriptions",
      call: "Subscription.aggregate",
      argument: `Subscription.lift(Chat.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.chat),
    toParentMessage: (message) => Chat.GotMessage({ message }),
  })`,
    }),
    chatFeature.callArgument({
      target: "view",
      call: "Views.compose",
      argument: `Chat.view(model.chat, (msg) => Chat.GotMessage({ message: msg }), h)`,
    }),
  ],
});

export const clientFoldkitModules = Effect.gen(function* () {
  yield* Devtools;
  yield* HttpApi;
  yield* HttpRpc;
  yield* WsPresence;
  yield* Chat;
});

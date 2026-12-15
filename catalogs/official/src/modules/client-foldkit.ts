import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { browserChatSource } from "./browser-chat-telemetry";
import { browserPresenceSource } from "./browser-presence-telemetry";
import * as Domain from "./domain";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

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
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "rest",
      value: "Rest.Model",
      import: {
        moduleSpecifier: "./features/rest",
        namespaceImport: "Rest",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Rest.GotMessage",
      import: {
        moduleSpecifier: "./features/rest",
        namespaceImport: "Rest",
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "update",
      functionName: "M.tagsExhaustive",
      field: "GotRestMessage",
      value: updateCaseValue("Rest", "rest"),
      import: {
        moduleSpecifier: "./features/rest",
        namespaceImport: "Rest",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "init",
      functionName: "Init.compose",
      argument: `Init.child(Rest, "rest", Rest.GotMessage)`,
      import: {
        moduleSpecifier: "./features/rest",
        namespaceImport: "Rest",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "view",
      functionName: "Views.compose",
      argument: `Rest.view(model.rest, (msg) => Rest.GotMessage({ message: msg }), h)`,
      import: {
        moduleSpecifier: "./features/rest",
        namespaceImport: "Rest",
      },
    },
  ],
} as const;

const Devtools = Catalog.module("client-foldkit-devtools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Foldkit DevTools",
  description: "Optional Foldkit runtime devtools for message inspection",
  on: [Targets.Foldkit],
  contributions: [
    Catalog.copy(
      "templates/client-foldkit-devtools/src/devtools.ts",
      Catalog.targetPath("src/devtools.ts"),
    ),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/entry.ts"),
      targetVariable: "program",
      functionName: "Runtime.makeApplication",
      field: "devTools",
      value: "devTools",
      import: {
        moduleSpecifier: "./devtools",
        namedImports: ["devTools"],
      },
    },
  ],
});

const HttpApi = Catalog.module("client-foldkit-http-api", {
  ...foldkitHttpApi,
  conflictsWith: ["client-foldkit-http-api-worker"],
  supportedRuntimes: ["bun", "node", "deno"],
  title: "HTTP API Client",
  description: "REST API client with Command pattern for Foldkit",
  implies: [
    {
      targetKind: "server",
      moduleId: "server-http-api",
    },
  ],
});

const HttpRpc = Catalog.module("client-foldkit-http-rpc", {
  supportedRuntimes: ["bun", "node", "deno"],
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
    Catalog.copy(
      "templates/client-foldkit-http-rpc/src/features/ticks.ts",
      Catalog.targetPath("src/features/ticks.ts"),
    ),
    Catalog.copy(
      "templates/client-foldkit-http-rpc/src/services/rpc-client.ts",
      Catalog.targetPath("src/services/rpc-client.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "ticks",
      value: "Ticks.Model",
      import: {
        moduleSpecifier: "./features/ticks",
        namespaceImport: "Ticks",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Ticks.GotMessage",
      import: {
        moduleSpecifier: "./features/ticks",
        namespaceImport: "Ticks",
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "update",
      functionName: "M.tagsExhaustive",
      field: "GotTicksMessage",
      value: updateCaseValue("Ticks", "ticks"),
      import: {
        moduleSpecifier: "./features/ticks",
        namespaceImport: "Ticks",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "init",
      functionName: "Init.compose",
      argument: `Init.child(Ticks, "ticks", Ticks.GotMessage)`,
      import: {
        moduleSpecifier: "./features/ticks",
        namespaceImport: "Ticks",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "subscriptions",
      functionName: "Subscription.aggregate",
      argument: `Subscription.lift(Ticks.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.ticks),
    toParentMessage: (message) => Ticks.GotMessage({ message }),
  })`,
      import: {
        moduleSpecifier: "effect",
        namedImports: ["Option"],
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "view",
      functionName: "Views.compose",
      argument: `Ticks.view(model.ticks, (msg) => Ticks.GotMessage({ message: msg }), h)`,
      import: {
        moduleSpecifier: "./features/ticks",
        namespaceImport: "Ticks",
      },
    },
  ],
});

const WsPresence = Catalog.module("client-foldkit-ws-presence", {
  supportedRuntimes: ["bun", "node", "deno"],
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
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "presence",
      value: "Presence.Model",
      import: {
        moduleSpecifier: "./features/presence",
        namespaceImport: "Presence",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Presence.GotMessage",
      import: {
        moduleSpecifier: "./features/presence",
        namespaceImport: "Presence",
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "update",
      functionName: "M.tagsExhaustive",
      field: "GotPresenceMessage",
      value: updateCaseValue("Presence", "presence"),
      import: {
        moduleSpecifier: "./features/presence",
        namespaceImport: "Presence",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "init",
      functionName: "Init.compose",
      argument: `Init.child(Presence, "presence", Presence.GotMessage)`,
      import: {
        moduleSpecifier: "./features/presence",
        namespaceImport: "Presence",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "subscriptions",
      functionName: "Subscription.aggregate",
      argument: `Subscription.lift(Presence.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.presence),
    toParentMessage: (message) => Presence.GotMessage({ message }),
  })`,
      import: {
        moduleSpecifier: "effect",
        namedImports: ["Option"],
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "view",
      functionName: "Views.compose",
      argument: `Presence.view(model.presence, (msg) => Presence.GotMessage({ message: msg }), h)`,
      import: {
        moduleSpecifier: "./features/presence",
        namespaceImport: "Presence",
      },
    },
  ],
});

const Chat = Catalog.module("client-foldkit-chat", {
  supportedRuntimes: ["bun", "node", "deno"],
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
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Model",
      functionName: "S.Struct",
      field: "chat",
      value: "Chat.Model",
      import: {
        moduleSpecifier: "./features/chat",
        namespaceImport: "Chat",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "Message",
      functionName: "S.Union",
      argument: "Chat.GotMessage",
      import: {
        moduleSpecifier: "./features/chat",
        namespaceImport: "Chat",
      },
    },
    {
      _tag: "ts-object-field",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "update",
      functionName: "M.tagsExhaustive",
      field: "GotChatMessage",
      value: updateCaseValue("Chat", "chat"),
      import: {
        moduleSpecifier: "./features/chat",
        namespaceImport: "Chat",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "init",
      functionName: "Init.compose",
      argument: `Init.child(Chat, "chat", Chat.GotMessage)`,
      import: {
        moduleSpecifier: "./features/chat",
        namespaceImport: "Chat",
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "subscriptions",
      functionName: "Subscription.aggregate",
      argument: `Subscription.lift(Chat.subscriptions)<Model, Message>({
    read: (model) => Option.some(model.chat),
    toParentMessage: (message) => Chat.GotMessage({ message }),
  })`,
      import: {
        moduleSpecifier: "effect",
        namedImports: ["Option"],
      },
    },
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/main.ts"),
      targetVariable: "view",
      functionName: "Views.compose",
      argument: `Chat.view(model.chat, (msg) => Chat.GotMessage({ message: msg }), h)`,
      import: {
        moduleSpecifier: "./features/chat",
        namespaceImport: "Chat",
      },
    },
  ],
});

export const clientFoldkitModules = Effect.gen(function* () {
  yield* Devtools;
  yield* HttpApi;
  yield* HttpRpc;
  yield* WsPresence;
  yield* Chat;
});

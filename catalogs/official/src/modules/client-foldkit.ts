import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";

const template = templates(new URL("../../templates/", import.meta.url));

const foldkitKind = "client-foldkit";

const domainTarget = {
  kind: "package",
  name: "domain",
};

const updateCaseValue = (namespace: string, modelField: string) =>
  `({ message }) => {
  const [nextChild, cmds] = ${namespace}.update(model.${modelField}, message);
  const commands = Command.mapMessages(cmds, (message) => ${namespace}.GotMessage({ message }));
  return { model: { ...model, ${modelField}: nextChild }, commands };
}`;

// Surface incompatible installed versions in Plan before adding subscription code.
const foldkitSubscriptionDependency = {
  _tag: "pkg-json-entry",
  path: "{{stack:targetPath}}/package.json",
  field: "dependencies",
  name: "foldkit",
  value: "0.170.0",
} as const;

export const clientFoldkitModules = defineModules(import.meta.url, [
  {
    id: "client-foldkit-devtools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Foldkit DevTools",
    description: "Optional Foldkit runtime devtools for message inspection",
    supportedOn: [{ _tag: "kind", kind: foldkitKind }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/devtools.ts",
        contents: template("./client-foldkit-devtools/src/devtools.ts"),
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/entry.ts",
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
  },
  {
    id: "client-foldkit-http-api",
    provides: ["client-http-api"],
    conflictsWith: ["client-foldkit-http-api-worker"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP API Client",
    description: "REST API client with Command pattern for Foldkit",
    supportedOn: [{ _tag: "kind", kind: foldkitKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-api-contracts",
      },
    ],
    implies: [
      {
        targetKind: "server",
        moduleId: "server-http-api",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      envExample("VITE_HTTP_API_URL", {
        group: "Client",
        comment: "Defaults to VITE_SERVER_URL.",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/rest.ts",
        contents: template("./client-foldkit-http-api/src/features/rest.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "view",
        functionName: "Views.compose",
        argument: `Rest.view(model.rest, (msg) => Rest.GotMessage({ message: msg }), h)`,
        import: {
          moduleSpecifier: "./features/rest",
          namespaceImport: "Rest",
        },
      },
    ],
  },
  {
    id: "client-foldkit-http-rpc",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "HTTP RPC Streaming",
    description: "RPC streaming client with Subscription pattern for Foldkit",
    supportedOn: [{ _tag: "kind", kind: foldkitKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-rpc-contracts",
      },
    ],
    implies: [
      {
        targetKind: "server",
        moduleId: "server-http-rpc",
      },
    ],
    contributions: [
      envExample("VITE_SERVER_URL", {
        group: "Client",
        value: "http://localhost:9000",
      }),
      envExample("VITE_RPC_URL", {
        group: "Client",
        comment: "Defaults to VITE_SERVER_URL.",
      }),
      foldkitSubscriptionDependency,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/ticks.ts",
        contents: template("./client-foldkit-http-rpc/src/features/ticks.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/rpc-client.ts",
        contents: template(
          "./client-foldkit-http-rpc/src/services/rpc-client.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "view",
        functionName: "Views.compose",
        argument: `Ticks.view(model.ticks, (msg) => Ticks.GotMessage({ message: msg }), h)`,
        import: {
          moduleSpecifier: "./features/ticks",
          namespaceImport: "Ticks",
        },
      },
    ],
  },
  {
    id: "client-foldkit-ws-presence",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "WebSocket Presence",
    description: "Real-time presence UI with WebSocket RPC for Foldkit",
    supportedOn: [{ _tag: "kind", kind: foldkitKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-ws-contracts",
      },
    ],
    implies: [
      {
        targetKind: "server",
        moduleId: "server-ws-presence",
      },
    ],
    contributions: [
      envExample("VITE_WS_URL", {
        group: "Client",
        value: "ws://localhost:9000/ws",
      }),
      foldkitSubscriptionDependency,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/presence.ts",
        contents: template(
          "./client-foldkit-ws-presence/src/features/presence.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/ws-client.ts",
        contents: template(
          "./client-foldkit-ws-presence/src/services/ws-client.ts",
        ),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "Resources",
        functionName: "Layer.mergeAll",
        argument: "PresenceClients.layer",
        import: {
          moduleSpecifier: "./services/ws-client",
          namedImports: ["PresenceClients"],
        },
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "view",
        functionName: "Views.compose",
        argument: `Presence.view(model.presence, (msg) => Presence.GotMessage({ message: msg }), h)`,
        import: {
          moduleSpecifier: "./features/presence",
          namespaceImport: "Presence",
        },
      },
    ],
  },
  {
    id: "client-foldkit-chat",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Chat",
    description: "AI chat UI with streaming and tool calls for Foldkit",
    supportedOn: [{ _tag: "kind", kind: foldkitKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-chat-contracts",
      },
      {
        _tag: "required-module",
        target: domainTarget,
        moduleId: "domain-rpc-contracts",
      },
    ],
    implies: [
      {
        targetKind: "server",
        moduleId: "server-chat-rpc",
      },
    ],
    contributions: [
      foldkitSubscriptionDependency,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/features/chat.ts",
        contents: template("./client-foldkit-chat/src/features/chat.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/chat-client.ts",
        contents: template("./client-foldkit-chat/src/services/chat-client.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "Resources",
        functionName: "Layer.mergeAll",
        argument: "ChatClient.layer",
        import: {
          moduleSpecifier: "./services/chat-client",
          namedImports: ["ChatClient"],
        },
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/ChatTelemetry.ts",
        contents: template("./client-react-chat/src/lib/ChatTelemetry.ts"),
        when: "telemetryEnabled",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/rpc-client.ts",
        contents: template(
          "./client-foldkit-http-rpc/src/services/rpc-client.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-object-field",
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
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
        path: "{{stack:targetPath}}/src/main.ts",
        targetVariable: "view",
        functionName: "Views.compose",
        argument: `Chat.view(model.chat, (msg) => Chat.GotMessage({ message: msg }), h)`,
        import: {
          moduleSpecifier: "./features/chat",
          namespaceImport: "Chat",
        },
      },
    ],
  },
]);

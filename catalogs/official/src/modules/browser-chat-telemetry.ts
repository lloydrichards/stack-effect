import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { exportSource } from "../packageExports";
import * as Targets from "../targetRegistry";
import * as Domain from "./domain";

const pkg = Catalog.packageJson();

const observabilityTarget = Targets.Package.named("observability");

const sourcePaths = {
  "client-react": "src/lib/atoms/chat-atom.ts",
  "client-foldkit": "src/features/chat.ts",
};

export const browserChatSource = (
  kind: keyof typeof sourcePaths,
  options?: {
    createOnly: boolean;
  },
) => {
  const path = sourcePaths[kind];

  return Catalog.copy(
    `templates/${kind}-chat/${path}`,
    Catalog.targetPath(path),
    options,
  );
};

const ChatObserver = Catalog.module("package-observability-browser-chat", {
  title: "Browser Chat Stream Observer",
  description: "Shared Effect stream instrumentation for browser chat",
  visibility: "internal",
  supportedRuntimes: Catalog.allRuntimes,
  on: [observabilityTarget],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/package-observability-browser-chat/src/Chat.ts",
      Catalog.targetPath("src/Chat.ts"),
    ),
    exportSource("Chat"),
    pkg.workspace("@repo/domain"),
  ],
});

const chatTelemetry = (kind: keyof typeof sourcePaths) =>
  Catalog.module(`${kind}-chat-telemetry`, {
    title: "Browser Chat Telemetry",
    description: "Record stream outcomes and time to first text for AI Chat",
    supportedRuntimes: Catalog.allRuntimes,
    on: [kind],
    dependencies: [
      Catalog.requiresModule(`${kind}-chat`),
      Catalog.requiresModule(ChatObserver, {
        on: observabilityTarget,
      }),
    ],
    contributions: [
      browserChatSource(kind),
      pkg.workspace("@repo/observability"),
    ],
  });

const ReactChatTelemetry = chatTelemetry("client-react");

const FoldkitChatTelemetry = chatTelemetry("client-foldkit");

export const browserChatTelemetryModules = Effect.gen(function* () {
  yield* ChatObserver;
  yield* ReactChatTelemetry;
  yield* FoldkitChatTelemetry;
});

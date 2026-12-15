import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const observabilityTarget = Targets.Package.named("observability");

const sourcePaths = {
  "client-react": "src/lib/web-socket-client.ts",
  "client-foldkit": "src/services/ws-client.ts",
};

export const browserPresenceSource = (
  kind: keyof typeof sourcePaths,
  options?: {
    createOnly: boolean;
  },
) => {
  const path = sourcePaths[kind];

  return Catalog.copy(
    `templates/${kind}-ws-presence/${path}`,
    Catalog.targetPath(path),
    options,
  );
};

const PresenceHooks = Catalog.module("package-observability-presence", {
  title: "WebSocket Presence Hooks",
  description: "Shared Effect RPC telemetry hooks for browser Presence",
  visibility: "internal",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [observabilityTarget],
  contributions: [
    Catalog.copy(
      "templates/package-observability-presence/src/Presence.ts",
      Catalog.targetPath("src/Presence.ts"),
    ),
    pkg.export("./Presence", "./src/Presence.ts"),
  ],
});

const presenceTelemetry = (kind: keyof typeof sourcePaths) =>
  Catalog.module(`${kind}-ws-presence-telemetry`, {
    title: "WebSocket Presence Telemetry",
    description:
      "Record browser socket retries and ping timeouts for WebSocket Presence",
    supportedRuntimes: ["bun", "node", "deno"],
    on: [kind],
    dependencies: [
      Catalog.requiresModule(`${kind}-ws-presence`),
      Catalog.requiresModule(PresenceHooks, {
        on: observabilityTarget,
      }),
    ],
    contributions: [
      browserPresenceSource(kind),
      pkg.dependency("@repo/observability", Catalog.workspaceDependency),
    ],
  });

const ReactPresenceTelemetry = presenceTelemetry("client-react");

const FoldkitPresenceTelemetry = presenceTelemetry("client-foldkit");

export const browserPresenceTelemetryModules = Effect.gen(function* () {
  yield* PresenceHooks;
  yield* ReactPresenceTelemetry;
  yield* FoldkitPresenceTelemetry;
});

import { Effect } from "effect";
import { alchemyModules } from "./modules/alchemy";
import { browserChatTelemetryModules } from "./modules/browser-chat-telemetry";
import { browserPresenceTelemetryModules } from "./modules/browser-presence-telemetry";
import { chatMcpModules } from "./modules/chat-mcp";
import { cliModules } from "./modules/cli";
import { clientModules } from "./modules/client";
import { clientFoldkitModules } from "./modules/client-foldkit";
import { WorkerHttp } from "./modules/cloudflare-worker";
import { VitePreset } from "./modules/config";
import { docsModules } from "./modules/docs";
import { domainModules } from "./modules/domain";
import { initModules } from "./modules/init";
import { mcpModules } from "./modules/mcp";
import { packageModules } from "./modules/packages";
import { serverModules } from "./modules/server";
import { workerHttpClientModules } from "./modules/worker-http-client";

/** Register each feature in published declaration order. */
export const modules = Effect.gen(function* () {
  yield* initModules;
  yield* VitePreset;
  yield* domainModules;
  yield* serverModules;
  yield* WorkerHttp;
  yield* mcpModules;
  yield* chatMcpModules;
  yield* clientModules;
  yield* clientFoldkitModules;
  yield* browserChatTelemetryModules;
  yield* browserPresenceTelemetryModules;
  yield* workerHttpClientModules;
  yield* alchemyModules;
  yield* packageModules;
  yield* cliModules;
  yield* docsModules;
});

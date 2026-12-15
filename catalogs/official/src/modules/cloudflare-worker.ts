import * as Catalog from "@stack-effect/author";
import * as Targets from "../targetRegistry";
import * as Domain from "./domain";
import { httpApiEffectApis } from "./server";

export const WorkerHttp = Catalog.module("cloudflare-worker-http", {
  title: "Worker API Endpoints",
  description: "Public health and hello endpoints using the shared domain API",
  provides: ["effect-http-api"],
  supportedRuntimes: Catalog.bunAndNode,
  on: [Targets.CloudflareWorker],
  dependencies: [
    httpApiEffectApis.dependency,
    Catalog.requiresModule(Domain.ApiContracts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/cloudflare-worker/src/Api.ts",
      Catalog.targetPath("src/Api.ts"),
    ),
    Catalog.copy(
      "templates/server-http-api/src/Api/HelloRateLimit.ts",
      Catalog.targetPath("src/HelloRateLimit.ts"),
    ),
  ],
  nextSteps: [
    "To limit GET /hello, set the Worker environment binding HELLO_RATE_LIMIT to the requests per minute allowed per isolate. The default is 0, which disables the limit.",
  ],
});

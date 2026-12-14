import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { httpApiEffectApis } from "./server";

const template = templates(new URL("../../templates/", import.meta.url));

export const cloudflareWorkerModules = defineModules(import.meta.url, [
  {
    id: "cloudflare-worker-http",
    title: "Worker API Endpoints",
    description:
      "Public health and hello endpoints using the shared domain API",
    provides: ["effect-http-api"],
    supportedRuntimes: ["bun", "node"],
    supportedOn: [{ _tag: "kind", kind: "cloudflare-worker" }],
    dependencies: [
      httpApiEffectApis.dependency,
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-api-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Api.ts",
        contents: template("./cloudflare-worker/src/Api.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/HelloRateLimit.ts",
        contents: template("./server-http-api/src/Api/HelloRateLimit.ts"),
      },
    ],
    nextSteps: [
      "To limit GET /hello, set the Worker environment binding HELLO_RATE_LIMIT to the requests per minute allowed per isolate. The default is 0, which disables the limit.",
    ],
  },
]);

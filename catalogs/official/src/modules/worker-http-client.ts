import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { CloudflareWorker } from "../targetRegistry";
import { reactHttpApi } from "./client";
import { foldkitHttpApi } from "./client-foldkit";

const workerApi = {
  title: "Worker API Client",
  description: "Effect HTTP API client for a Cloudflare Worker",
  implies: [
    { targetKind: CloudflareWorker.kind, moduleId: "cloudflare-worker-http" },
  ],
  supportedRuntimes: Catalog.bunAndNode,
} as const;

const ReactWorkerApi = Catalog.module("client-react-http-api-worker", {
  ...reactHttpApi,
  ...workerApi,
  conflictsWith: ["client-react-http-api", "client-react-http-api-todos"],
});

export const FoldkitWorkerApi = Catalog.module(
  "client-foldkit-http-api-worker",
  {
    ...foldkitHttpApi,
    ...workerApi,
    conflictsWith: ["client-foldkit-http-api"],
  },
);

export const workerHttpClientModules = Effect.gen(function* () {
  yield* ReactWorkerApi;
  yield* FoldkitWorkerApi;
});

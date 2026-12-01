// @effect-diagnostics unstableApiUsage:off OpenApi and HttpServerResponse are unstable Effect 4 APIs.
import { HttpRouter, HttpServerResponse } from "effect/http";
import { OpenApi } from "effect/http-api";
import { DocumentedApi } from "./DocumentedApi";

export const OpenApiRoutes = HttpRouter.add(
  "GET",
  "/openapi.json",
  HttpServerResponse.jsonUnsafe(OpenApi.fromApi(DocumentedApi)),
);

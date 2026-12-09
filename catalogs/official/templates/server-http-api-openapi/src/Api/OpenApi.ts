import { HttpRouter, HttpServerResponse } from "effect/http";
import { OpenApi } from "effect/http-api";
import { DocumentedApi } from "./DocumentedApi";

export const OpenApiRoutes = HttpRouter.add(
  "GET",
  "/openapi.json",
  HttpServerResponse.jsonUnsafe(OpenApi.fromApi(DocumentedApi)),
);

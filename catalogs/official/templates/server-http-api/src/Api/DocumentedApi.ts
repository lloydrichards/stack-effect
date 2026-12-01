import { HealthGroup, HelloGroup } from "@repo/domain/Api";
import { HttpApi } from "effect/http-api";

const ServerApi = HttpApi.make("Api");

// NOTE: Modules append the HTTP API groups they serve, so the OpenAPI document
// and the docs page cover every endpoint. Add a group you serve yourself here.
export const DocumentedApi = ServerApi.add(HealthGroup, HelloGroup);

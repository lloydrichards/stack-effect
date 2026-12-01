import { Api } from "@repo/domain/Api";
{{stack:#if module=server-http-api-todos}}import { TodoApi } from "@repo/domain/TodoApi";
{{stack:/if}}
/** Every typed HTTP API this server serves, merged so its OpenAPI document covers them all. */
export const DocumentedApi = Api{{stack:#if module=server-http-api-todos}}.addHttpApi(TodoApi){{stack:/if}};

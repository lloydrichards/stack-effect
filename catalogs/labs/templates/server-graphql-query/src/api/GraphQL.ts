import { {{stack:#if telemetryEnabled}}Array as Arr, {{stack:/if}}{{stack:#if telemetryMetrics}}Clock, Duration, Metric, {{stack:/if}}Effect, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { {{stack:#if telemetryEnabled}}type ExecutionResult, {{stack:/if}}graphql } from "graphql";
import { catalogSchema } from "../graphql/schema";
import { CatalogItems } from "../services/CatalogItems";

const GraphQLRequest = Schema.Struct({
  query: Schema.NonEmptyString,
  variables: Schema.optionalKey(
    Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown)),
  ),
  operationName: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

{{stack:#if telemetryMetrics}}const GraphQLOperationDuration = Metric.timer("graphql.operation.duration", {
  description: "Time to execute a GraphQL operation",
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const operationAttributes = ({ data, errors }: ExecutionResult) => {
  if (errors === undefined || errors.length === 0) {
    return { outcome: "success", error_kind: "none" };
  }

  const internal = Arr.some(
    errors,
    ({ path, extensions }) =>
      path !== undefined &&
      extensions["code"] !== "BAD_USER_INPUT" &&
      extensions["code"] !== "ITEM_NOT_FOUND",
  );
  const outcome = data == null ? "rejected" : "partial";
  if (internal) return { outcome, error_kind: "internal" };
  const validation =
    data === undefined ||
    Arr.some(
      errors,
      ({ extensions }) => extensions["code"] === "BAD_USER_INPUT",
    );
  return { outcome, error_kind: validation ? "validation" : "missing_item" };
};

{{stack:/if}}export const GraphQLRoutes = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const schema = catalogSchema(yield* CatalogItems);

    yield* router.add(
      "POST",
      "/graphql",
      HttpServerRequest.schemaBodyJson(GraphQLRequest).pipe(
        Effect.matchEffect({
          onFailure: () =>
            HttpServerResponse.json(
              {
                errors: [{ message: "Expected a JSON GraphQL request" }],
              },
              { status: 400 },
            ),
          onSuccess: Effect.fnUntraced(function* ({
            query,
            variables,
            operationName,
          }) {
            const context = yield* Effect.context();
{{stack:#if telemetryMetrics}}            const start = yield* Clock.monotonicTimeNanos;
{{stack:/if}}
            const result = yield* Effect.promise((signal) =>
              graphql({
                schema,
                source: query,
                variableValues: variables ?? undefined,
                operationName: operationName ?? undefined,
                contextValue: { context, signal },
              }),
            );

{{stack:#if telemetryEnabled}}            const attributes = operationAttributes(result);
{{stack:/if}}{{stack:#if telemetryMetrics}}            const end = yield* Clock.monotonicTimeNanos;
            yield* Metric.update(
              Metric.withAttributes(GraphQLOperationDuration, attributes),
              Duration.nanos(end - start),
            );
{{stack:/if}}{{stack:#if telemetryTraces}}            yield* Effect.annotateCurrentSpan({
              "graphql.outcome": attributes.outcome,
              "graphql.error.kind": attributes.error_kind,
            });
{{stack:/if}}{{stack:#if telemetryLogs}}            if (attributes.error_kind === "internal") {
              yield* Effect.logWarning(
                "GraphQL operation returned internal errors",
              ).pipe(Effect.annotateLogs(attributes));
            }

{{stack:/if}}            return yield* HttpServerResponse.json(result, {
              status: result.data === undefined ? 400 : 200,
            });
          }),
        }),
      ),
    );
  }),
);

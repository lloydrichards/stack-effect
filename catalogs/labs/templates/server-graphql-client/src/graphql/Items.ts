import {
  UpstreamItem,
  UpstreamItemId,
  UpstreamItemNotFound,
} from "@repo/domain/UpstreamItem";
import {
  {{stack:#if telemetryEnabled}}Cause, Exit, Option,{{stack:/if}}
  {{stack:#if telemetryMetrics}}Clock, Duration, Metric,{{stack:/if}}
  Effect,
  Predicate,
  Schema,
} from "effect";
import { GraphQL, GraphQLClient, GraphQLGroup } from "effect/graphql";

const FindItem = GraphQL.query("FindItem", {
  document: `query FindItem($id: ID!) {
    item(id: $id) { id name }
  }`,
  variables: { id: UpstreamItemId },
  result: Schema.Struct({ item: Schema.NullOr(UpstreamItem) }),
});

{{stack:#if telemetryMetrics}}const FindItemDuration = Metric.timer("graphql.upstream.lookup.duration", {
  description: "Time to look up an upstream GraphQL item",
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const observeLookup = Effect.fnUntraced(function* <A, E, R>(
  lookup: Effect.Effect<A, E, R>,
  classifyError: (error: E) => string,
) {
{{stack:/if}}{{stack:#if telemetryMetrics}}  const started = yield* Clock.monotonicTimeNanos;
{{stack:/if}}{{stack:#if telemetryEnabled}}  const recordLookupOutcome = Effect.fnUntraced(function* (
    exit: Exit.Exit<A, E>,
  ) {
    let outcome = "found";
    if (Exit.isFailure(exit)) {
      const error = Cause.findErrorOption(exit.cause);
      if (Option.isSome(error)) {
        outcome = classifyError(error.value);
      } else {
        outcome = Cause.hasInterruptsOnly(exit.cause)
          ? "interrupted"
          : "defect";
      }
    }
{{stack:/if}}{{stack:#if telemetryMetrics}}    const ended = yield* Clock.monotonicTimeNanos;
    yield* Metric.update(
      Metric.withAttributes(FindItemDuration, { outcome }),
      Duration.nanos(ended - started),
    );
{{stack:/if}}{{stack:#if telemetryTraces}}    yield* Effect.annotateCurrentSpan({
      "graphql.upstream.outcome": outcome,
    });
{{stack:/if}}{{stack:#if telemetryLogs}}    if (
      outcome !== "found" &&
      outcome !== "not_found" &&
      outcome !== "interrupted"
    ) {
      yield* Effect.logWarning("Upstream GraphQL lookup failed").pipe(
        Effect.annotateLogs({ outcome }),
      );
    }
{{stack:/if}}{{stack:#if telemetryEnabled}}  });
  return yield* lookup.pipe(Effect.onExit(recordLookupOutcome));
});

{{stack:/if}}export const makeItemLookup = Effect.gen(function* () {
  const client = yield* GraphQLClient.make(GraphQLGroup.make(FindItem));

  return Effect.fn("GraphQLItems.lookup")(
    function* (id: UpstreamItemId) {
      const { item } = yield* client.FindItem({ id }).pipe(
        Effect.catchTag("GraphQLClientError", (error) => {
          const { reason } = error;

          const missingItem =
            Predicate.isTagged(reason, "ResponseError") &&
            reason.errors.length === 1 &&
            reason.errors[0].extensions?.["code"] === "ITEM_NOT_FOUND";

          return Effect.fail(
            missingItem ? new UpstreamItemNotFound({ id }) : error,
          );
        }),
      );

      if (item === null) {
        return yield* new UpstreamItemNotFound({ id });
      }

      return item;
    },
{{stack:#if telemetryEnabled}}    (lookup) =>
      observeLookup(lookup, (error) =>
        Schema.is(UpstreamItemNotFound)(error) ? "not_found" : error.reason._tag,
      ),
{{stack:/if}}  );
});

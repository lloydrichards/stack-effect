import * as Cloudflare from "@alchemy.run/cloudflare";
import * as SQL from "@alchemy.run/cloudflare/D1/SQL";
import { Effect, Layer{{stack:#if telemetryMetrics}}, Metric{{stack:/if}}, Schema } from "effect";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";
import { SqlClient } from "effect/sql/SqlClient";

const targetPath = {{stack:targetPathJson}};

const DatabaseHealth = Schema.Struct({
  ok: Schema.Boolean,
  checkedAt: Schema.NullOr(Schema.String),
});

const DatabaseApi = HttpApi.make("DatabaseApi").add(
  HttpApiGroup.make("database").add(
    HttpApiEndpoint.get("health", "/db/health", { success: DatabaseHealth }),
  ),
);

{{stack:#if telemetryMetrics}}const healthChecks = Metric.counter("d1.health.checks", { incremental: true });
const healthCheckDuration = Metric.timer("d1.health.duration");

{{stack:/if}}{{stack:#if telemetryEnabled}}const recordHealthOutcome = Effect.fnUntraced(function* (
  outcome: "healthy" | "missing_migration_row" | "query_error",
) {
{{stack:/if}}{{stack:#if telemetryMetrics}}  yield* Metric.update(Metric.withAttributes(healthChecks, { outcome }), 1);
{{stack:/if}}{{stack:#if telemetryTraces}}  yield* Effect.annotateCurrentSpan({ "db.health.outcome": outcome });
{{stack:/if}}{{stack:#if telemetryLogs}}  if (outcome === "query_error") {
    yield* Effect.logWarning("D1 health check query failed").pipe(
      Effect.annotateLogs({ outcome }),
    );
  }
{{stack:/if}}{{stack:#if telemetryEnabled}}});

{{stack:/if}}/** Reads the row the first migration writes, so a response proves the migration ran. */
export const checkDatabaseHealth = Effect.gen(function* () {
  const sql = yield* SqlClient;

  const rows = yield* sql<{ checked_at: string }>`
    SELECT checked_at FROM db_health WHERE id = 1
  `;

  const row = rows[0];

  return { ok: row !== undefined, checkedAt: row?.checked_at ?? null };
}){{stack:#if telemetryEnabled}}.pipe(
  Effect.tap(({ ok }) =>
    recordHealthOutcome(ok ? "healthy" : "missing_migration_row"),
  ),
  Effect.tapError(() => recordHealthOutcome("query_error")),
{{stack:/if}}{{stack:#if telemetryMetrics}}  Effect.trackDuration(healthCheckDuration),
{{stack:/if}}{{stack:#if telemetryTraces}}  Effect.withSpan("D1.checkDatabaseHealth"),
{{stack:/if}}{{stack:#if telemetryEnabled}}){{stack:/if}};

// Alchemy applies the SQL files in this directory, in order, when the Worker deploys.
export const DatabaseRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const database = yield* Cloudflare.D1.Database(
      "{{stack:packageName}}-database",
      {
        migrations: `${targetPath}/migrations`,
      },
    );

    const sql = yield* SQL.D1(yield* Cloudflare.D1.QueryDatabase(database));

    const DatabaseHandlers = HttpApiBuilder.group(
      DatabaseApi,
      "database",
      (handlers) =>
        handlers.handle("health", () =>
          checkDatabaseHealth.pipe(
            Effect.provideService(SqlClient, sql),
            Effect.orDie,
          ),
        ),
    );

    return HttpApiBuilder.layer(DatabaseApi).pipe(
      Layer.provide(DatabaseHandlers),
    );
  }),
);

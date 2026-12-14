import { Effect{{stack:#if telemetryMetrics}}, Metric{{stack:/if}}{{stack:#if telemetryLogs}}, Predicate{{stack:/if}} } from "effect";

type MigrationFailure = {
  readonly _tag: string;
  readonly kind?: string;
};

/** @internal */
export const observeMigrations = (engine: "sqlite" | "postgresql") => {
{{stack:#if telemetryMetrics}}  const migrationDuration = Metric.timer("db.migrations.duration", {
    attributes: { engine },
  });

  const migrationFailures = Metric.counter("db.migrations.failures", {
    incremental: true,
    attributes: { engine },
  });

  const appliedMigrations = Metric.counter("db.migrations.applied", {
    incremental: true,
    attributes: { engine },
  });

{{stack:/if}}  return <A extends ReadonlyArray<unknown>, E extends MigrationFailure, R>(
    migration: Effect.Effect<A, E, R>,
  ) =>
    migration.pipe(
{{stack:#if telemetryMetrics}}      Effect.trackDuration(migrationDuration),
      Effect.trackErrors(migrationFailures, () => 1),
      Effect.trackSuccesses(appliedMigrations, (applied) => applied.length),
{{stack:/if}}{{stack:#if telemetryLogs}}      Effect.tap((applied) =>
        Effect.logInfo("Database migrations finished").pipe(
          Effect.annotateLogs({ engine, applied: applied.length }),
        ),
      ),
      Effect.tapError((error) =>
        Effect.logWarning("Database migrations failed").pipe(
          Effect.annotateLogs({
            engine,
            reason: Predicate.isTagged(error, "MigrationError")
              ? error.kind
              : error._tag,
          }),
        ),
      ),
{{stack:/if}}{{stack:#if telemetryTraces}}      Effect.withSpan(
        engine === "sqlite" ? "SqliteMigrations.run" : "PostgresMigrations.run",
      ),
{{stack:/if}}    );
};

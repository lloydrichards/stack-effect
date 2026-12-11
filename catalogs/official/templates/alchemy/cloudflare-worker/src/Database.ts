import * as Cloudflare from "@alchemy.run/cloudflare";
import * as SQL from "@alchemy.run/cloudflare/D1/SQL";
import { Effect, Layer, Schema } from "effect";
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

/** Reads the row the first migration writes, so a response proves the migration ran. */
export const checkDatabaseHealth = Effect.gen(function* () {
  const sql = yield* SqlClient;
  const rows = yield* sql<{ checked_at: string }>`
    SELECT checked_at FROM db_health WHERE id = 1
  `;
  const row = rows[0];
  return { ok: row !== undefined, checkedAt: row?.checked_at ?? null };
});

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

import * as SecureRandom from "effect/crypto/SecureRandom";
import {
  type CreateTodoInput,
  Todo,
  TodoId,
  TodoNotFound,
  TodoPersistenceError,
  type UpdateTodoInput,
} from "@repo/domain/Todo";
import { Context, Effect, Layer, Schema{{stack:#if telemetryMetrics}}, Cause, Clock, Duration, Exit, Metric, Option{{stack:/if}} } from "effect";
import { SqlClient } from "effect/sql/SqlClient";

const TodoRow = Todo.mapFields((fields) => ({
  ...fields,
  completed: Schema.BooleanFromBit,
}));

const PersistenceError = new TodoPersistenceError({
  message: "Todo persistence operation failed",
});

{{stack:#if telemetryMetrics}}const repositoryCalls = Metric.counter("todo.repository.operations", {
  incremental: true,
});
const repositoryDuration = Metric.timer("todo.repository.duration");
const persistenceFailures = Metric.counter(
  "todo.repository.persistence_failures",
  { incremental: true },
);
const listSize = Metric.histogram("todo.repository.list_size", {
  boundaries: [0, 1, 5, 10, 25, 50, 100, 500, 1000],
});

{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}type PersistenceStage = "sql" | "row_decode" | "id_generation" | "empty_insert";

{{stack:/if}}{{stack:#if telemetryMetrics}}const recordPersistenceFailure = (stage: PersistenceStage) =>
  Metric.update(Metric.withAttributes(persistenceFailures, { stage }), 1);

{{stack:/if}}const logPersistenceCause = (cause: unknown{{stack:#if telemetryLogsOrMetrics}}, stage: PersistenceStage{{stack:/if}}) =>
  Effect.logError("Todo persistence operation failed", cause){{stack:#if telemetryLogsOrMetrics}}.pipe(
{{stack:/if}}{{stack:#if telemetryLogs}}    Effect.annotateLogs({ stage }),
{{stack:/if}}{{stack:#if telemetryMetrics}}    Effect.andThen(recordPersistenceFailure(stage)),
{{stack:/if}}{{stack:#if telemetryLogsOrMetrics}}  ){{stack:/if}};

{{stack:#if telemetryMetrics}}const operationOutcome = (
  exit: Exit.Exit<unknown, TodoNotFound | TodoPersistenceError>,
) => {
  if (Exit.isSuccess(exit)) return "success";
  if (Exit.hasDies(exit)) return "defect";
  if (Cause.hasInterruptsOnly(exit.cause)) return "interrupted";
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause));
  return Schema.is(TodoNotFound)(error) ? "not_found" : "persistence_error";
};

const observeOperation =
  (operation: "create" | "list" | "get" | "update" | "delete") =>
  <A, E extends TodoNotFound | TodoPersistenceError, R>(
    effect: Effect.Effect<A, E, R>,
  ) =>
    Effect.gen(function* () {
      const started = yield* Clock.monotonicTimeNanos;
      return yield* effect.pipe(
        Effect.onExit(
          Effect.fnUntraced(function* (exit) {
            const finished = yield* Clock.monotonicTimeNanos;
            const attributes = { operation, outcome: operationOutcome(exit) };
            yield* Metric.update(
              Metric.withAttributes(repositoryCalls, attributes),
              1,
            );
            yield* Metric.update(
              Metric.withAttributes(repositoryDuration, attributes),
              Duration.nanos(finished - started),
            );
          }),
        ),
      );
    });{{stack:/if}}

const decodeTodo = (row: unknown) =>
  Schema.decodeUnknownEffect(TodoRow)(row).pipe(
    Effect.tapError((cause) => logPersistenceCause(cause{{stack:#if telemetryLogsOrMetrics}}, "row_decode"{{stack:/if}})),
    Effect.mapError(() => PersistenceError),
  );

const decodeTodos = (rows: ReadonlyArray<unknown>) =>
  Effect.forEach(rows, decodeTodo);

export class TodoRepository extends Context.Service<
  TodoRepository,
  {
    readonly create: (
      input: CreateTodoInput,
    ) => Effect.Effect<Todo, TodoPersistenceError>;
    readonly list: Effect.Effect<ReadonlyArray<Todo>, TodoPersistenceError>;
    readonly get: (
      id: TodoId,
    ) => Effect.Effect<Todo, TodoNotFound | TodoPersistenceError>;
    readonly update: (
      id: TodoId,
      input: UpdateTodoInput,
    ) => Effect.Effect<Todo, TodoNotFound | TodoPersistenceError>;
    readonly delete: (
      id: TodoId,
    ) => Effect.Effect<Todo, TodoNotFound | TodoPersistenceError>;
  }
>()("TodoRepository") {
  static readonly layer = Layer.effect(
    TodoRepository,
    Effect.gen(function* () {
      const sql = yield* SqlClient;
      const crypto = yield* SecureRandom.SecureRandom;

      const run = <A, E, R>(effect: Effect.Effect<A, E, R>{{stack:#if telemetryLogsOrMetrics}}, stage: PersistenceStage = "sql"{{stack:/if}}) =>
        effect.pipe(
          Effect.tapError((cause) => logPersistenceCause(cause{{stack:#if telemetryLogsOrMetrics}}, stage{{stack:/if}})),
          Effect.mapError(() => PersistenceError),
        );

      const generateId = run(crypto.uuidV4(){{stack:#if telemetryLogsOrMetrics}}, "id_generation"{{stack:/if}}).pipe(
        Effect.map((id) => TodoId.make(id)),
      );

      const list = Effect.gen(function* () {
        const rows = yield* run(
          sql`SELECT id, title, completed FROM todos ORDER BY id`,
        );

        return yield* decodeTodos(rows);
      }).pipe(Effect.withSpan("TodoRepository.list"){{stack:#if telemetryMetrics}}, Effect.trackSuccesses(listSize, (rows) => rows.length), observeOperation("list"){{stack:/if}}{{stack:#if telemetryLogs}}, Effect.annotateLogs({ operation: "list" }){{stack:/if}});

      const get = Effect.fn("TodoRepository.get")(function* (id: TodoId) {
        const rows = yield* run(
          sql`SELECT id, title, completed FROM todos WHERE id = ${id}`,
        );

        const row = rows[0];

        if (row === undefined) {
          return yield* new TodoNotFound({ id });
        }

        return yield* decodeTodo(row);
      }{{stack:#if telemetryMetrics}}, observeOperation("get"){{stack:/if}}{{stack:#if telemetryLogs}}, Effect.annotateLogs({ operation: "get" }){{stack:/if}});

      const create = Effect.fn("TodoRepository.create")(function* (
        input: CreateTodoInput,
      ) {
        const id = yield* generateId;

        const rows = yield* run(sql`
          INSERT INTO todos (id, title, completed)
          VALUES (${id}, ${input.title}, 0)
          RETURNING id, title, completed
        `);

        const row = rows[0];

        if (row === undefined) {
{{stack:#if telemetryMetrics}}          yield* recordPersistenceFailure("empty_insert");
{{stack:/if}}{{stack:#if telemetryLogs}}          yield* Effect.logError("Todo insert did not return a row").pipe(
            Effect.annotateLogs({ stage: "empty_insert" }),
          );
{{stack:/if}}          return yield* new TodoPersistenceError({
            message: "Creating a todo did not return the created row",
          });
        }

        return yield* decodeTodo(row);
      }{{stack:#if telemetryMetrics}}, observeOperation("create"){{stack:/if}}{{stack:#if telemetryLogs}}, Effect.annotateLogs({ operation: "create" }){{stack:/if}});

      const update = Effect.fn("TodoRepository.update")(function* (
        id: TodoId,
        input: UpdateTodoInput,
      ) {
        const completed = input.completed ? 1 : 0;

        const rows = yield* run(sql`
          UPDATE todos
          SET title = ${input.title}, completed = ${completed}
          WHERE id = ${id}
          RETURNING id, title, completed
        `);

        const row = rows[0];

        if (row === undefined) {
          return yield* new TodoNotFound({ id });
        }

        return yield* decodeTodo(row);
      }{{stack:#if telemetryMetrics}}, observeOperation("update"){{stack:/if}}{{stack:#if telemetryLogs}}, Effect.annotateLogs({ operation: "update" }){{stack:/if}});

      const remove = Effect.fn("TodoRepository.remove")(function* (id: TodoId) {
        const rows = yield* run(sql`
          DELETE FROM todos
          WHERE id = ${id}
          RETURNING id, title, completed
        `);

        const row = rows[0];

        if (row === undefined) {
          return yield* new TodoNotFound({ id });
        }

        return yield* decodeTodo(row);
      }{{stack:#if telemetryMetrics}}, observeOperation("delete"){{stack:/if}}{{stack:#if telemetryLogs}}, Effect.annotateLogs({ operation: "delete" }){{stack:/if}});

      return TodoRepository.of({ create, list, get, update, delete: remove });
    }),
  );
}

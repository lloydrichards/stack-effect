// @effect-diagnostics unstableApiUsage:off This example uses the pinned AtomHttpApi and Reactivity APIs.
import type { TodoId } from "@repo/domain/Todo";
import { TodoApi } from "@repo/domain/TodoApi";
import { Effect, Match } from "effect";
import { FetchHttpClient } from "effect/http";
import { AtomHttpApi, Reactivity } from "effect/reactivity";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:9000";
const TODO_LIST_KEYS = ["todos"];

class TodoClient extends AtomHttpApi.Service<TodoClient>()("TodoClient", {
  api: TodoApi,
  httpClient: FetchHttpClient.layer,
  baseUrl: SERVER_URL,
}) {}

export const todoListAtom = TodoClient.query("todos", "list", {
  reactivityKeys: TODO_LIST_KEYS,
  staleTime: "15 seconds",
  timeToLive: "1 minute",
});

type TodoMutation =
  | { readonly _tag: "create"; readonly title: string }
  | {
      readonly _tag: "update";
      readonly id: TodoId;
      readonly title: string;
      readonly completed: boolean;
    }
  | { readonly _tag: "delete"; readonly id: TodoId };

export const todoMutationAtom = TodoClient.runtime.fn((command: TodoMutation) =>
  Effect.gen(function* () {
    const client = yield* TodoClient;

    yield* Match.valueTags(command, {
      create: ({ title }) =>
        Effect.asVoid(client.todos.create({ payload: { title } })),
      update: ({ id, title, completed }) =>
        Effect.asVoid(
          client.todos.update({
            params: { id },
            payload: { title, completed },
          }),
        ),
      delete: ({ id }) =>
        Effect.asVoid(client.todos.delete({ params: { id } })),
    });

    return command._tag;
  }).pipe(Reactivity.mutation(TODO_LIST_KEYS)),
);

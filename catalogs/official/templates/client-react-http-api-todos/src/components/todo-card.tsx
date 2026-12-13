import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Array as Arr, String as Str, Option } from "effect";
import { Check, Plus, RefreshCw, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { AsyncResult } from "effect/reactivity";
import {
  TodoMutation,
  todoListAtom,
  todoMutationAtom,
} from "@/lib/atoms/todo-atom";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type ListState = "loading" | "failed" | "empty" | "ready";

const toListState = (state: {
  hasLoaded: boolean;
  isWaiting: boolean;
  isFailure: boolean;
  count: number;
}): ListState => {
  if (!state.hasLoaded && state.isWaiting) return "loading";

  if (!state.hasLoaded && state.isFailure) return "failed";

  if (state.count === 0) return "empty";

  return "ready";
};

export const TodoCard = () => {
  const list = useAtomValue(todoListAtom);
  const [mutation, execute] = useAtom(todoMutationAtom);
  const refresh = useAtomRefresh(todoListAtom);
  const [title, setTitle] = useState("");
  const value = AsyncResult.value(list);
  const hasLoaded = Option.isSome(value);
  const todos = Option.getOrElse(value, () => []);

  const isLoadingList =
    AsyncResult.isInitial(list) || AsyncResult.isWaiting(list);

  const isWaiting = isLoadingList || AsyncResult.isWaiting(mutation);
  const isListFailure = AsyncResult.isFailure(list);

  const listState = toListState({
    hasLoaded,
    isWaiting: isLoadingList,
    isFailure: isListFailure,
    count: todos.length,
  });

  useEffect(() => {
    if (
      AsyncResult.isSuccess(mutation) &&
      !mutation.waiting &&
      mutation.value === "create"
    ) {
      setTitle("");
    }
  }, [mutation]);

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextTitle = Str.trim(title);

    if (nextTitle.length === 0 || isWaiting) return;
    execute(TodoMutation.create({ title: nextTitle }));
  };

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader className="border-b bg-muted/30">
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle>Todos</CardTitle>
            <CardDescription>
              Persistent tasks from the HTTP API
            </CardDescription>
          </div>
          <div className="rounded-full border bg-background px-2.5 py-1 font-medium text-muted-foreground text-xs tabular-nums">
            {Arr.filter(todos, (todo) => !todo.completed).length} open
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 pt-4">
        <form className="flex gap-2" onSubmit={handleCreate}>
          <Input
            aria-label="New todo title"
            disabled={isWaiting}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="What needs doing?"
            value={title}
          />
          <Button
            aria-label="Add todo"
            disabled={Str.trim(title).length === 0 || isWaiting}
            size="icon"
            type="submit"
          >
            <Plus aria-hidden="true" />
          </Button>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
          {listState === "loading" && (
            <div className="flex h-full min-h-32 items-center justify-center gap-2 p-6 text-muted-foreground text-sm">
              <RefreshCw className="size-4 animate-spin" />
              Loading todos…
            </div>
          )}
          {listState === "failed" && (
            <div className="flex h-full min-h-32 flex-col items-center justify-center gap-3 p-6 text-center">
              <div>
                <p className="font-medium text-sm">Could not load todos</p>
                <p className="mt-1 text-muted-foreground text-xs">
                  Check that the server is running, then try again.
                </p>
              </div>
              <Button
                onClick={refresh}
                size="sm"
                type="button"
                variant="outline"
              >
                <RefreshCw />
                Try again
              </Button>
            </div>
          )}
          {listState === "empty" && (
            <div className="flex h-full min-h-32 flex-col items-center justify-center gap-2 p-6 text-center">
              <div className="rounded-full border bg-muted p-2">
                <Check className="size-4 text-muted-foreground" />
              </div>
              <p className="font-medium text-sm">Nothing on your list</p>
              <p className="max-w-52 text-muted-foreground text-xs">
                Add a task above. It will still be here after the server
                restarts.
              </p>
            </div>
          )}
          {listState === "ready" && (
            <ul className="divide-y">
              {Arr.map(todos, (todo) => (
                <li className="group flex items-center gap-3 p-3" key={todo.id}>
                  <button
                    aria-label={
                      todo.completed
                        ? `Mark ${todo.title} incomplete`
                        : `Mark ${todo.title} complete`
                    }
                    className="flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors data-[completed=true]:border-primary data-[completed=true]:bg-primary data-[completed=true]:text-primary-foreground"
                    data-completed={todo.completed}
                    disabled={isWaiting}
                    onClick={() =>
                      execute(
                        TodoMutation.update({
                          id: todo.id,
                          title: todo.title,
                          completed: !todo.completed,
                        }),
                      )
                    }
                    type="button"
                  >
                    {todo.completed ? <Check className="size-3" /> : null}
                  </button>
                  <span
                    className="min-w-0 flex-1 truncate text-sm data-[completed=true]:text-muted-foreground data-[completed=true]:line-through"
                    data-completed={todo.completed}
                    title={todo.title}
                  >
                    {todo.title}
                  </span>
                  <Button
                    aria-label={`Delete ${todo.title}`}
                    className="opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    disabled={isWaiting}
                    onClick={() =>
                      execute(TodoMutation.delete({ id: todo.id }))
                    }
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {AsyncResult.isFailure(mutation) && !mutation.waiting ? (
          <p className="text-destructive text-xs" role="alert">
            The latest change could not be saved.
          </p>
        ) : null}

        {hasLoaded && isListFailure ? (
          <div className="flex items-center justify-between gap-3" role="alert">
            <p className="text-destructive text-xs">Could not refresh todos.</p>
            <Button
              disabled={isLoadingList}
              onClick={refresh}
              size="sm"
              type="button"
              variant="ghost"
            >
              <RefreshCw />
              Refresh
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};

import { Deferred, Effect, Exit, Layer } from "effect";

// BrowserWorkerRunner closes the port as soon as it receives [1]. In a
// dedicated worker that discards scheduled tasks, including RPC cleanup.
// End the outer scope first so the handlers finish before the port closes.
export const launchWorker = <E>(
  worker: Layer.Layer<never, E>,
  port: EventTarget,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const shutdown = yield* Deferred.make<void>();

      const onMessage = (event: Event) => {
        if (!(event instanceof MessageEvent)) return;
        const data: unknown = event.data;

        if (!Array.isArray(data) || data[0] !== 1) return;
        event.stopImmediatePropagation();
        Deferred.doneUnsafe(shutdown, Exit.void);
      };

      yield* Effect.acquireRelease(
        Effect.sync(() => port.addEventListener("message", onMessage, true)),
        () =>
          Effect.sync(() =>
            port.removeEventListener("message", onMessage, true),
          ),
      );
      yield* Layer.build(worker);

      yield* Deferred.await(shutdown);
    }),
  );

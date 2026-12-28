import * as BrowserWorkerRunner from "@effect/platform-browser/BrowserWorkerRunner";
import { assert, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer } from "effect";
import { RpcServer } from "effect/rpc";
import { launchWorker } from "../../app/workers/recipe-builder/launch";

it.live(
  "finishes a pending catalog load's cleanup before closing the worker port",
  () =>
    Effect.gen(function* () {
      const { port1, port2 } = new MessageChannel();
      const started = yield* Deferred.make<void>();
      const cleaned = yield* Deferred.make<string>();

      yield* Effect.addFinalizer(() => Effect.sync(() => port2.close()));
      port2.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data === "cleaned")
          Deferred.doneUnsafe(cleaned, Exit.succeed(event.data));
      };

      const load = Effect.gen(function* () {
        yield* Deferred.succeed(started, undefined);

        return yield* Effect.never;
      }).pipe(
        Effect.onInterrupt(() =>
          Effect.gen(function* () {
            yield* Effect.yieldNow;
            port1.postMessage("cleaned");
          }),
        ),
      );

      const worker = Layer.effectDiscard(Effect.forkScoped(load)).pipe(
        Layer.provide(RpcServer.layerProtocolWorkerRunner),
        // oxlint-disable-next-line effecttsgo/unstable-api-usage -- Exercise the browser runner on a real port without closing the Vitest page.
        Layer.provide(BrowserWorkerRunner.layerMessagePort(port1)),
      );

      const running = yield* Effect.forkScoped(launchWorker(worker, port1));
      yield* Deferred.await(started);
      port2.postMessage([1]);
      yield* Fiber.join(running);
      assert.strictEqual(yield* Deferred.await(cleaned), "cleaned");
    }),
);

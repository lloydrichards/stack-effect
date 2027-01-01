import { IncrementCounterRpc } from "@repo/domain/CounterRpc";
import { Effect, Number as Num, Ref } from "effect";
import { Entity } from "effect/cluster";

export const CounterEntity = Entity.make("Counter", [IncrementCounterRpc]);

export const CounterEntityLayer = CounterEntity.toLayer(
  Effect.gen(function* () {
    // Cluster builds a handler for each active entity ID.
    const count = yield* Ref.make(0);

    return {
      Increment: () => Ref.updateAndGet(count, Num.increment),
    };
  }),
);

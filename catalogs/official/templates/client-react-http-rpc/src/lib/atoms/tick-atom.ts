import type { TickEvent } from "@repo/domain/Rpc";
import { Effect, Match, Stream } from "effect";
import { runtime } from "../atom";
import { RpcClient } from "../rpc-client";

export const tickAtom = runtime.fn(({ abort = false }: { abort?: boolean }) => {
  if (abort) return Stream.fromEffect(Effect.interrupt);

  return Stream.unwrap(
    Effect.map(RpcClient, ({ client }) => client.tick({ ticks: 10 })),
  ).pipe(
    Stream.provide(RpcClient.layer),
    Stream.catchTags({
      RpcClientError: (e) => Stream.die(e),
    }),
    Stream.mapAccum(
      () => ({ acc: "" }),
      (
        state,
        event: TickEvent,
      ): [
        { acc: string },
        ReadonlyArray<{ text: string; event: TickEvent }>,
      ] => {
        const acc = Match.valueTags(event, {
          starting: () => "Start",
          tick: () => `${state.acc}.`,
          end: () => `${state.acc} End`,
        });

        return [{ acc }, [{ text: acc, event }]];
      },
    ),
  );
});

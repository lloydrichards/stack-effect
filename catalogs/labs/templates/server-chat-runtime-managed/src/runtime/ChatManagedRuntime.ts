import type { ChatId, ChatMessage } from "@repo/domain/Chat";
import { ChatWatchEvent } from "@repo/domain/ChatManagedRpc";
import type { ChatNotFound, GenerationInProgress } from "@repo/domain/ChatRpc";
import type { ChatTurnOptions } from "@repo/domain/ChatTurnOptions";
import {
  Array as Arr,
  {{stack:#if telemetryEnabled}}Cause,{{stack:/if}}
  {{stack:#if telemetryMetrics}}Clock,{{stack:/if}}
  Context,
  {{stack:#if telemetryMetrics}}Duration,{{stack:/if}}
  Effect,
  Exit,
  FiberMap,
  HashMap,
  Layer,
  {{stack:#if telemetryEnabled}}Match,{{stack:/if}}
  {{stack:#if telemetryMetrics}}Metric,{{stack:/if}}
  Option,
  PubSub,
  Ref,
  Scope,
  Semaphore,
  Stream,
} from "effect";
import { ChatRuntime } from "./ChatRuntime";
import { ChatSessions } from "./ChatSessions";

type LiveEvent = readonly [ChatId, ChatWatchEvent];

{{stack:#if telemetryMetrics}}const ActiveWatchers = Metric.gauge("ai.chat.managed.watchers.active", {
  description: "Open managed-chat watch streams",
});
const ReplaySize = Metric.histogram("ai.chat.managed.replay.events", {
  description: "Events replayed when opening a managed-chat watch stream",
  boundaries: [0, 1, 10, 100, 1_000, 10_000],
});
const HandoffDuration = Metric.timer("ai.chat.managed.handoff.duration", {
  description: "Time to hand a managed-chat send to the generation fiber",
});

{{stack:/if}}{{stack:#if telemetryEnabled}}const handoffOutcome = (
  exit: Exit.Exit<unknown, ChatNotFound | GenerationInProgress>,
) => {
  if (Exit.isSuccess(exit)) return "accepted";
  const error = Cause.findErrorOption(exit.cause);
  if (Option.isSome(error)) {
    return Match.valueTags(error.value, {
      ChatNotFound: () => "chat_not_found",
      GenerationInProgress: () => "generation_in_progress",
    });
  }
  return Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failed";
};

{{stack:/if}}export class ChatManagedRuntime extends Context.Service<
  ChatManagedRuntime,
  {
    readonly send: (input: {
      readonly chatId: ChatId;
      readonly message: ChatMessage;
      readonly options?: ChatTurnOptions | undefined;
    }) => Effect.Effect<void, ChatNotFound | GenerationInProgress>;
    readonly watch: (
      chatId: ChatId,
    ) => Stream.Stream<ChatWatchEvent, ChatNotFound>;
    readonly interrupt: (chatId: ChatId) => Effect.Effect<void, ChatNotFound>;
  }
>()("ChatManagedRuntime") {
  static readonly layer = Layer.effect(
    ChatManagedRuntime,
    Effect.gen(function* () {
      const runtime = yield* ChatRuntime;
      const sessions = yield* ChatSessions;

      const events = yield* Ref.make<
        HashMap.HashMap<ChatId, ReadonlyArray<ChatWatchEvent>>
      >(HashMap.empty());

      const messages = yield* Ref.make<
        HashMap.HashMap<ChatId, ReadonlyArray<ChatMessage>>
      >(HashMap.empty());

      const activeFibers = yield* FiberMap.make<ChatId, void>();
      const liveEvents = yield* PubSub.unbounded<LiveEvent>();
      const eventLock = yield* Semaphore.make(1);

      const publish = Effect.fnUntraced(
        function* (chatId: ChatId, event: ChatWatchEvent) {
          yield* Ref.update(events, (current) =>
            HashMap.set(current, chatId, [
              ...Option.getOrElse(HashMap.get(current, chatId), Arr.empty),
              event,
            ]),
          );
          yield* PubSub.publish(liveEvents, [chatId, event] as const);
        },
        (_) => Effect.uninterruptible(_),
        (_) => eventLock.withPermit(_),
      );

      return ChatManagedRuntime.of({
        send: Effect.fn("ChatManagedRuntime.send")(
          function* ({ chatId, message, options }) {
{{stack:#if telemetryMetrics}}            const started = yield* Clock.monotonicTimeNanos;
{{stack:/if}}            const reservation = yield* Scope.make();

{{stack:#if telemetryEnabled}}            const recordHandoffOutcome = Effect.fnUntraced(function* (
              exit: Exit.Exit<unknown, ChatNotFound | GenerationInProgress>,
            ) {
              const outcome = handoffOutcome(exit);
{{stack:/if}}{{stack:#if telemetryMetrics}}              const ended = yield* Clock.monotonicTimeNanos;
              yield* Metric.update(
                Metric.withAttributes(HandoffDuration, { outcome }),
                Duration.nanos(ended - started),
              );
{{stack:/if}}{{stack:#if telemetryTraces}}              yield* Effect.annotateCurrentSpan({
                "chat.managed.handoff.outcome": outcome,
              });
{{stack:/if}}{{stack:#if telemetryLogs}}              if (outcome === "failed") {
                yield* Effect.logWarning("Managed chat handoff failed").pipe(
                  Effect.annotateLogs({ outcome }),
                );
              }
{{stack:/if}}{{stack:#if telemetryEnabled}}            });

{{stack:/if}}            yield* Effect.gen(function* () {
              const ai = yield* sessions
                .reserveScoped(chatId)
                .pipe(Scope.provide(reservation));

              const userEvent = ChatWatchEvent.cases["user-message"].make({
                message,
              });

              yield* publish(chatId, userEvent);

              const history = yield* Ref.modify(messages, (current) => {
                const nextMessages = [
                  ...Option.getOrElse(HashMap.get(current, chatId), Arr.empty),
                  message,
                ];

                return [
                  nextMessages,
                  HashMap.set(current, chatId, nextMessages),
                ] as const;
              });

              // A successful fork takes ownership of closing the reservation.
              yield* FiberMap.run(
                activeFibers,
                chatId,
                runtime.generate(history, options, ai).pipe(
                  Stream.tap((part) =>
                    publish(
                      chatId,
                      ChatWatchEvent.cases["assistant-part"].make({ part }),
                    ),
                  ),
                  Stream.runDrain,
                  Effect.onExit((exit) => Scope.close(reservation, exit)),
                ),
              );
            }).pipe(
              Effect.onError((cause) =>
                Scope.close(reservation, Exit.failCause(cause)),
              ),
{{stack:#if telemetryEnabled}}              Effect.onExit(recordHandoffOutcome),
{{stack:/if}}            );
          },
          // Complete the reservation handoff even if the sending request is interrupted.
          Effect.uninterruptible,
        ),
        watch: (chatId) =>
          Stream.unwrap(
            Effect.gen(function* () {
              yield* sessions.ensure(chatId);

              // Capture history and subscribe under the same lock so each event
              // is either in the snapshot or queued for live delivery.
              const { replay, subscription } = yield* eventLock.withPermit(
                Effect.gen(function* () {
                  const current = yield* Ref.get(events);

                  const replay = Option.getOrElse(
                    HashMap.get(current, chatId),
                    () => [],
                  );

                  const subscription = yield* PubSub.subscribe(liveEvents);

                  return { replay, subscription };
                }),
              );
{{stack:#if telemetryMetrics}}              yield* Effect.acquireRelease(
                Metric.modify(ActiveWatchers, 1),
                () => Metric.modify(ActiveWatchers, -1),
              );
              yield* Metric.update(ReplaySize, replay.length);
{{stack:/if}}{{stack:#if telemetryTraces}}              yield* Effect.annotateCurrentSpan({
                "chat.managed.replay.events": replay.length,
              });
{{stack:/if}}
              const live = Stream.fromSubscription(subscription).pipe(
                Stream.filter(([eventChatId]) => eventChatId === chatId),
                Stream.map(([, event]) => event),
              );

              return Stream.fromIterable(replay).pipe(Stream.concat(live));
            }),
          ),
        interrupt: Effect.fn("ChatManagedRuntime.interrupt")(
          function* (chatId) {
            yield* sessions.ensure(chatId);
            yield* FiberMap.remove(activeFibers, chatId);
          },
        ),
      });
    }),
  );
}

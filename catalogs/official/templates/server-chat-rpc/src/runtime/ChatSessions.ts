import { AiChatService } from "@repo/ai/AiChatService";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { ChatId } from "@repo/domain/Chat";
import { ChatNotFound, GenerationInProgress } from "@repo/domain/ChatRpc";
{{stack:#if runtime=bun}}import { layer as PlatformCryptoLayer } from "@effect/platform-bun/BunCrypto";{{stack:/if}}{{stack:#if runtime=node}}import { layer as PlatformCryptoLayer } from "@effect/platform-node/NodeCrypto";{{stack:/if}}{{stack:#if runtime=deno}}import { layer as PlatformCryptoLayer } from "@effect/platform-deno/DenoCrypto";{{stack:/if}}
import {
  Context,
  Effect,
  HashMap,
  Layer,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}  Option,
  Ref,
  type Scope,
} from "effect";

const openSessionAi = Layer.build(Layer.fresh(AiChatService.layer)).pipe(
  Effect.map(Context.get(AiChatService)),
);

type ChatSession = {
  active: boolean;
  ai: AiChatService["Service"];
};

{{stack:#if telemetryMetrics}}const residentSessions = Metric.gauge("ai.chat.sessions.resident");
const activeGenerations = Metric.gauge("ai.chat.sessions.active_generations");
const rejectedReservations = Metric.counter(
  "ai.chat.sessions.rejected_reservations",
  {
    incremental: true,
  },
);

{{stack:/if}}export class ChatSessions extends Context.Service<
  ChatSessions,
  {
    readonly openScoped: Effect.Effect<
      AiChatService["Service"],
      never,
      Scope.Scope
    >;
    readonly start: Effect.Effect<{ readonly chatId: ChatId }>;
    readonly ensure: (chatId: ChatId) => Effect.Effect<void, ChatNotFound>;
    readonly reserveScoped: (
      chatId: ChatId,
    ) => Effect.Effect<
      AiChatService["Service"],
      ChatNotFound | GenerationInProgress,
      Scope.Scope
    >;
  }
>()("ChatSessions") {
  static readonly layer = Layer.effect(
    ChatSessions,
    Effect.gen(function* () {
      const sessions = yield* Ref.make<HashMap.HashMap<ChatId, ChatSession>>(
        HashMap.empty(),
      );

      const appContext = yield* Effect.context<Scope.Scope>();
      const crypto = yield* SecureRandom.SecureRandom;
{{stack:#if telemetryMetrics}}      yield* Metric.modify(residentSessions, 0);
      yield* Metric.modify(activeGenerations, 0);
      yield* Effect.addFinalizer(() =>
        Effect.flatMap(Ref.get(sessions), (current) =>
          Metric.modify(residentSessions, -HashMap.size(current)),
        ),
      );
{{stack:/if}}
      const reserve = (chatId: ChatId) =>
        Ref.modify(
          sessions,
          (
            current,
          ): readonly [
            Effect.Effect<
              AiChatService["Service"],
              ChatNotFound | GenerationInProgress
            >,
            HashMap.HashMap<ChatId, ChatSession>,
          ] =>
            Option.match(HashMap.get(current, chatId), {
              onNone: () =>
                [Effect.fail(new ChatNotFound({ chatId })), current] as const,
              onSome: (session) =>
                session.active
                  ? ([
                      Effect.fail(new GenerationInProgress({ chatId })),
                      current,
                    ] as const)
                  : ([
                      Effect.succeed(session.ai),
                      HashMap.set(current, chatId, {
                        ...session,
                        active: true,
                      }),
                    ] as const),
            }),
        ).pipe(Effect.flatten);

      const release = (chatId: ChatId) =>
        Ref.update(sessions, (current) =>
          Option.match(HashMap.get(current, chatId), {
            onNone: () => current,
            onSome: (session) =>
              HashMap.set(current, chatId, { ...session, active: false }),
          }),
        );

      return ChatSessions.of({
        openScoped: openSessionAi,
        start: Effect.gen(function* () {
          const chatId = ChatId.make(yield* crypto.uuidV4().pipe(Effect.orDie));
          const ai = yield* Effect.setContext(openSessionAi, appContext);
          const session: ChatSession = { active: false, ai };
          yield* Ref.update(sessions, HashMap.set(chatId, session)){{stack:#if telemetryMetrics}}.pipe(
            Effect.tap(() => Metric.modify(residentSessions, 1)),
            Effect.uninterruptible,
          ){{stack:/if}};

          return { chatId };
        }).pipe(Effect.withSpan("ChatSessions.start")),
        ensure: Effect.fn("ChatSessions.ensure")(function* (chatId) {
          const current = yield* Ref.get(sessions);

          if (!HashMap.has(current, chatId)) {
            return yield* new ChatNotFound({ chatId });
          }
        }),
        reserveScoped: Effect.fn("ChatSessions.reserveScoped")((chatId) =>
          Effect.acquireRelease(
            reserve(chatId){{stack:#if telemetryMetrics}}.pipe(
              Effect.tap(() => Metric.modify(activeGenerations, 1)),
              Effect.tapError((error) =>
                Metric.update(
                  Metric.withAttributes(rejectedReservations, {
                    reason: error._tag,
                  }),
                  1,
                ),
              ),
            ){{stack:/if}},
            () =>
              release(chatId){{stack:#if telemetryMetrics}}.pipe(
                Effect.tap(() => Metric.modify(activeGenerations, -1)),
              ){{stack:/if}},
          ),
        ),
      });
    }),
  ).pipe(Layer.provide(PlatformCryptoLayer));
}

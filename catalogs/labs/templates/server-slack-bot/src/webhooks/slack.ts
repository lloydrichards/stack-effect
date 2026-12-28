import * as SlackChat from "@effect/chat-slack/SlackChat";
import * as Bot from "@repo/chat-bot/Bot";
import {
  {{stack:#if telemetryEnabled}}Cause, Exit,{{stack:/if}}
  {{stack:#if telemetryMetrics}}Clock, Metric,{{stack:/if}}
  Config,
  Duration,
  Effect,
  Layer,
  Predicate,
  Schema,
} from "effect";
import { Chat, ChatHandler, ChatMessage } from "effect/chat";
import { Mac, SecureRandom } from "effect/crypto";
import { FetchHttpClient } from "effect/http";

const SlackBotConfig = Config.all({
  enabled: Config.Boolean("SLACK_BOT_ENABLED").pipe(Config.withDefault(false)),
});

const SlackSecret = Schema.Redacted(Schema.NonEmptyString);

const SlackCredentialsConfig = Config.all({
  appId: Config.NonEmptyString("SLACK_APP_ID"),
  teamId: Config.NonEmptyString("SLACK_TEAM_ID"),
  botToken: Config.schema(SlackSecret, "SLACK_BOT_TOKEN"),
  signingSecret: Config.schema(SlackSecret, "SLACK_SIGNING_SECRET"),
});

const SlackWebhookDeadline = Duration.millis(2_500);

{{stack:#if telemetryMetrics}}const SlackReplyDuration = Metric.timer("slack.reply.duration", {
  description: "Time spent handling an admitted Slack mention",
  boundaries: [10, 50, 100, 250, 500, 1_000, 2_000, 2_500, 3_000],
});

{{stack:/if}}const MentionReplies = ChatHandler.layer(
  Effect.fn("SlackBot.reply")(function* (event) {
    if (
      !Predicate.isTagged(event, "MessageCreated") ||
      event.message.author.isBot ||
      !ChatMessage.mentionsSelf(event.message)
    ) {
      return;
    }

    const chat = yield* Chat.Chat;
{{stack:#if telemetryEnabled}}    let stage: "start_thread" | "post_reply" = "start_thread";
{{stack:/if}}{{stack:#if telemetryMetrics}}    const start = yield* Clock.monotonicTimeNanos;
{{stack:/if}}{{stack:#if telemetryEnabled}}    const recordReplyOutcome = Effect.fnUntraced(function* (
      exit: Exit.Exit<void, Effect.Error<ReturnType<typeof Bot.reply>>>,
    ) {
      let outcome = "replied";
      if (Exit.isFailure(exit)) {
        outcome = Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failed";
      }
{{stack:/if}}{{stack:#if telemetryMetrics}}      const end = yield* Clock.monotonicTimeNanos;
      yield* Metric.update(
        Metric.withAttributes(SlackReplyDuration, { stage, outcome }),
        Duration.nanos(end - start),
      );
{{stack:/if}}{{stack:#if telemetryTraces}}      yield* Effect.annotateCurrentSpan({
        "slack.reply.stage": stage,
        "slack.reply.outcome": outcome,
        "slack.webhook.deadline_ms": Duration.toMillis(SlackWebhookDeadline),
      });
{{stack:/if}}{{stack:#if telemetryLogs}}      if (outcome === "interrupted") {
        yield* Effect.logWarning("Slack reply interrupted").pipe(
          Effect.annotateLogs({ stage }),
        );
      }
{{stack:/if}}{{stack:#if telemetryEnabled}}    });

{{stack:/if}}    yield* chat.startThread(event.thread, event.message.id).pipe(
{{stack:#if noTelemetry}}      Effect.flatMap((thread) => Bot.reply(thread, event.message)),
{{stack:/if}}{{stack:#if telemetryEnabled}}      Effect.flatMap((thread) => {
        stage = "post_reply";
        return Bot.reply(thread, event.message);
      }),
      Effect.onExit(recordReplyOutcome),
{{stack:/if}}      Effect.tapError((error) =>
        Effect.logWarning("Slack reply failed").pipe(
          Effect.annotateLogs({ reason: error.reason._tag{{stack:#if telemetryLogs}}, stage{{stack:/if}} }),
        ),
      ),
      Effect.mapError(() => new ChatHandler.NotAccepted()),
    );
  }),
);

export const SlackBotRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { enabled } = yield* SlackBotConfig;

    if (!enabled) return Layer.empty;

    const options = yield* SlackCredentialsConfig;

    return SlackChat.layerWebhook({
      ...options,
      path: "/webhooks/slack",
      deadline: SlackWebhookDeadline,
    }).pipe(
      Layer.provide(MentionReplies),
      Layer.provide(SlackChat.layer(options)),
      Layer.provide(Chat.layer),
      Layer.provide(
        Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      ),
      Layer.provide(FetchHttpClient.layer),
    );
  }),
);

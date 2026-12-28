import { GitHubIssueEvent } from "@repo/domain/GitHubIssueEvent";
import {
  ByteSize,
  Config,
  Effect,
  Layer,
  {{stack:#if telemetryMetrics}}Metric,{{stack:/if}}
  Option,
  {{stack:#if telemetryEnabled}}Predicate,{{stack:/if}}
  Redacted,
  Schema,
  String,
} from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { chooseIssueLabel, GitHubLabels } from "./issue-label";

const decodeIssueEvent = Schema.decodeEffect(
  Schema.fromJsonString(GitHubIssueEvent),
);

const hex = Schema.decodeUnknownEffect(Schema.Uint8ArrayFromHex);

const GitHubIssueWebhookConfig = Config.all({
  secret: Config.Redacted("GITHUB_WEBHOOK_SECRET"),
});

{{stack:#if telemetryMetrics}}const GitHubDeliveries = Metric.counter("github.webhook.deliveries", {
  description: "Authenticated and rejected GitHub webhook outcomes",
  incremental: true,
});

{{stack:/if}}const deliveryStatus = {
  auth_rejected: 401,
  invalid_payload: 400,
  body_too_large: 413,
  ignored_event: 204,
  ignored_action: 204,
  label_requested: 204,
  label_failed: 502,
};

const respond = (outcome: keyof typeof deliveryStatus) =>
  Effect.void.pipe(
{{stack:#if telemetryMetrics}}    Effect.andThen(
      Metric.update(Metric.withAttributes(GitHubDeliveries, { outcome }), 1),
    ),
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.andThen(
      Effect.annotateCurrentSpan({ "github.webhook.outcome": outcome }),
    ),
{{stack:/if}}{{stack:#if telemetryLogs}}    Effect.andThen(
      outcome === "label_failed"
        ? Effect.logWarning("GitHub issue label request failed").pipe(
            Effect.annotateLogs({ outcome }),
          )
        : Effect.void,
    ),
{{stack:/if}}    Effect.as(HttpServerResponse.empty({ status: deliveryStatus[outcome] })),
  );

{{stack:#if telemetryEnabled}}const observeBodyReadFailure = ({
  reason,
}: Effect.Error<HttpServerRequest.HttpServerRequest["arrayBuffer"]>) =>
  Predicate.isTagged(reason, "RequestParseError") && reason.reason === "BodyTooLarge"
    ? Effect.asVoid(respond("body_too_large"))
    : Effect.void;

{{stack:/if}}export const GitHubIssueWebhook = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const mac = yield* Mac.Mac;
    const labels = yield* GitHubLabels;
    const { secret } = yield* GitHubIssueWebhookConfig;

    const key = yield* Mac.key(
      Mac.hmacSha256,
      new TextEncoder().encode(Redacted.value(secret)),
    );

    yield* router.add("POST", "/webhooks/github", (request) =>
      Effect.gen(function* () {
        const header = request.headers["x-hub-signature-256"];

        if (header === undefined || !String.startsWith(header, "sha256=")) {
          return yield* respond("auth_rejected");
        }

        const signed = yield* hex(String.slice(header, 7)).pipe(Effect.option);

        if (Option.isNone(signed)) {
          return yield* respond("auth_rejected");
        }

        // Bound the raw read before authenticating the delivery.
        const raw = yield* request.arrayBuffer.pipe(
          Effect.provideService(
            HttpServerRequest.MaxBodySize,
            ByteSize.kibibytes(256),
          ),
{{stack:#if telemetryEnabled}}          Effect.tapError(observeBodyReadFailure),
{{stack:/if}}        );

        if (!(yield* mac.verify(key, signed.value, new Uint8Array(raw)))) {
          return yield* respond("auth_rejected");
        }

        if (request.headers["x-github-event"] !== "issues") {
          return yield* respond("ignored_event");
        }

        const event = yield* decodeIssueEvent(
          new TextDecoder().decode(raw),
        ).pipe(Effect.option);

        if (Option.isNone(event)) {
          return yield* respond("invalid_payload");
        }

        if (event.value.action !== "opened") {
          return yield* respond("ignored_action");
        }

        return yield* labels
          .add(
            chooseIssueLabel({
              repository: event.value.repository.full_name,
              issueNumber: event.value.issue.number,
            }),
          )
          .pipe(
            Effect.matchEffect({
              onSuccess: () => respond("label_requested"),
              onFailure: () => respond("label_failed"),
            }),
          );
      }),
    );
  }),
).pipe(
  Layer.provide(
    Mac.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  ),
);

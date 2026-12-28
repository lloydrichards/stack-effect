import { DiscordPing, DiscordPong } from "@repo/domain/DiscordInteraction";
import {
  ByteSize,
  Config,
  Effect,
  Layer,
  {{stack:#if telemetryMetrics}}Metric,{{stack:/if}}
  Option,
  {{stack:#if telemetryEnabled}}Predicate,{{stack:/if}}
  Schema,
} from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

const hex = Schema.decodeUnknownEffect(Schema.Uint8ArrayFromHex);
const decodePing = Schema.decodeEffect(Schema.fromJsonString(DiscordPing));

const DiscordConfig = Config.all({
  publicKey: Config.String("DISCORD_PUBLIC_KEY"),
});

{{stack:#if telemetryMetrics}}const DiscordDeliveries = Metric.counter("discord.webhook.deliveries", {
  description: "Discord interaction webhook outcomes",
  incremental: true,
});

{{stack:/if}}const errorStatus = {
  auth_rejected: 401,
  invalid_ping: 400,
  body_too_large: 413,
};

const respond = (outcome: keyof typeof errorStatus | "pong") =>
  Effect.void.pipe(
{{stack:#if telemetryMetrics}}    Effect.andThen(
      Metric.update(Metric.withAttributes(DiscordDeliveries, { outcome }), 1),
    ),
{{stack:/if}}{{stack:#if telemetryTraces}}    Effect.andThen(
      Effect.annotateCurrentSpan({ "discord.webhook.outcome": outcome }),
    ),
{{stack:/if}}    Effect.andThen(
      outcome === "pong"
        ? HttpServerResponse.json(DiscordPong.make({ type: 1 }))
        : Effect.succeed(
            HttpServerResponse.empty({
              status: errorStatus[outcome],
            }),
          ),
    ),
  );

{{stack:#if telemetryEnabled}}const observeBodyReadFailure = ({
  reason,
}: Effect.Error<HttpServerRequest.HttpServerRequest["arrayBuffer"]>) =>
  Predicate.isTagged(reason, "RequestParseError") && reason.reason === "BodyTooLarge"
    ? Effect.asVoid(respond("body_too_large"))
    : Effect.void;

{{stack:/if}}export const DiscordInteractions = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const signature = yield* Signature.Signature;
    const { publicKey } = yield* DiscordConfig;

    const key = yield* hex(publicKey).pipe(
      Effect.flatMap((bytes) => Signature.publicKey(Signature.ed25519, bytes)),
    );

    yield* router.add("POST", "/webhooks/discord", (request) =>
      Effect.gen(function* () {
        const timestamp = request.headers["x-signature-timestamp"];

        const signed = yield* hex(request.headers["x-signature-ed25519"]).pipe(
          Effect.option,
        );

        if (
          timestamp === undefined ||
          !/^\d+$/.test(timestamp) ||
          Option.isNone(signed)
        ) {
          return yield* respond("auth_rejected");
        }

        // Bound the raw read before authenticating the delivery.
        const raw = yield* request.arrayBuffer.pipe(
          Effect.provideService(
            HttpServerRequest.MaxBodySize,
            ByteSize.kibibytes(4),
          ),
{{stack:#if telemetryEnabled}}          Effect.tapError(observeBodyReadFailure),
{{stack:/if}}        );

        const prefix = new TextEncoder().encode(timestamp);
        const data = new Uint8Array(prefix.length + raw.byteLength);
        data.set(prefix);
        data.set(new Uint8Array(raw), prefix.length);

        if (!(yield* signature.verify(key, signed.value, data))) {
          return yield* respond("auth_rejected");
        }

        const ping = yield* decodePing(new TextDecoder().decode(raw)).pipe(
          Effect.option,
        );

        if (Option.isNone(ping)) {
          return yield* respond("invalid_ping");
        }

        return yield* respond("pong");
      }),
    );
  }),
).pipe(
  Layer.provide(
    Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  ),
);

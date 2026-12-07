// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI command API.
import { HelloGroup } from "@repo/domain/Api";
import { Effect, Match, Schema } from "effect";
import { HttpClient, HttpClientError } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { Command, Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const SERVER_URL =
  import.meta.env["VITE_SERVER_URL"] || "http://localhost:9000";

const Model = Schema.TaggedUnion({
  Hydrating: {},
  Ready: {},
  Received: { message: Schema.String },
  Limited: { retryAfter: Schema.optional(Schema.String) },
  Failed: {},
});

const Message = UiSchema.TaggedEnum({
  Mounted: {},
  ClickedSend: {},
  ReceivedResponse: { response: Model },
});

const EnableSend = Mount.make("hello/EnableSend", {}, () =>
  Effect.succeed(Message.Mounted()),
);

class SendHello extends Command.Service<SendHello>()("hello/SendHello", {
  args: {},
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const hello = yield* HttpApiClient.fromGroup(HelloGroup, {
        baseUrl: SERVER_URL,
        transformClient: HttpClient.filterStatusOk,
      });

      return () =>
        hello.get().pipe(
          Effect.match({
            onSuccess: ({ message }) => Model.cases.Received.make({ message }),
            onFailure: (error) => {
              if (
                !HttpClientError.isHttpClientError(error) ||
                error.response?.status !== 429
              ) {
                return Model.cases.Failed.make({});
              }

              return Model.cases.Limited.make({
                retryAfter: error.response.headers["retry-after"],
              });
            },
          }),
          Effect.map((response) => Message.ReceivedResponse({ response })),
        );
    }),
  );
}

export const HelloPanel = Html.component({
  name: "HelloPanel",
  model: Model,
  message: Message,
})
  .make({
    init: () => Model.cases.Hydrating.make({}),
    update: {
      Mounted: () => Model.cases.Ready.make({}),
      ClickedSend: ($) => $.run(SendHello.make({})),
      ReceivedResponse: (_, { response }) => response,
    },
    view: (h, model) => {
      const sending = h.isRunning(SendHello);

      return h.section.attr("aria-labelledby", "hello-heading").children(
        h.div.class("panel-heading").children(
          h.div(
            h.h2.attr("id", "hello-heading").children("Hello API"),
            h.code("GET /hello"),
          ),
          h.button
            .attr("type", "button")
            .onMount(EnableSend())
            .on("click", Message.ClickedSend())
            .disabled(sending || model._tag === "Hydrating")
            .children(sending ? "Sending…" : "Send request"),
        ),
        h.p.attr("role", "status").children(
          sending
            ? "Waiting for the server…"
            : Match.valueTags(model, {
                Hydrating: () => "Preparing the client…",
                Ready: () => "Send a request to see the server reply.",
                Received: ({ message }) => message,
                Limited: ({ retryAfter }) =>
                  retryAfter
                    ? `Too many requests. Retry-After: ${retryAfter}.`
                    : "Too many requests. Wait before trying again.",
                Failed: () =>
                  "The request failed. Check that the API server is running and try again.",
              }),
        ),
      );
    },
  })
  .pipe(Component.provide(SendHello.layer));

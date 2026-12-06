// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI command API.
import { HelloGroup } from "@repo/domain/Api";
import { Effect, Match, Schema } from "effect";
import { HttpClient, HttpClientError } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Response = Schema.TaggedUnion({
  Ready: {},
  Received: { message: Schema.String },
  Limited: { retryAfter: Schema.optionalKey(Schema.String) },
  Failed: {},
});

const Message = UiSchema.TaggedEnum({
  ClickedSend: {},
  ReceivedResponse: { response: Response },
});

class SendHello extends Command.Service<SendHello>()("hello/SendHello", {
  args: {},
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const hello = yield* HttpApiClient.fromGroup(HelloGroup, {
        baseUrl: import.meta.env["VITE_SERVER_URL"] || "http://localhost:9000",
        transformClient: HttpClient.filterStatusOk,
      });

      return () =>
        hello.get().pipe(
          Effect.match({
            onSuccess: ({ message }) =>
              Message.ReceivedResponse({
                response: Response.cases.Received.make({ message }),
              }),
            onFailure: (error) => {
              if (
                !HttpClientError.isHttpClientError(error) ||
                error.response?.status !== 429
              ) {
                return Message.ReceivedResponse({
                  response: Response.cases.Failed.make({}),
                });
              }

              const retryAfter = error.response.headers["retry-after"];
              return Message.ReceivedResponse({
                response: Response.cases.Limited.make(
                  retryAfter === undefined ? {} : { retryAfter },
                ),
              });
            },
          }),
        );
    }),
  );
}

export const HelloPanel = Html.component({
  name: "HelloPanel",
  model: Response,
  message: Message,
})
  .make({
    init: () => Response.cases.Ready.make({}),
    update: {
      ClickedSend: ($) => $.run(SendHello.make({})),
      ReceivedResponse: (_, { response }) => response,
    },
    view: (h, response) => {
      const sending = h.isRunning(SendHello);

      return h.section.attr("aria-labelledby", "hello-heading").children(
        h.div.class("panel-heading").children(
          h.div(
            h.h2.attr("id", "hello-heading").children("Hello API"),
            h.code("GET /hello"),
          ),
          h.button
            .attr("type", "button")
            .on("click", Message.ClickedSend())
            .disabled(sending)
            .children(sending ? "Sending…" : "Send request"),
        ),
        h.p.attr("role", "status").children(
          sending
            ? "Waiting for the server…"
            : Match.valueTags(response, {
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

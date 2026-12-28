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

      return h.section
        .attr("aria-labelledby", "hello-heading")
        .class("mt-8 overflow-hidden rounded-xl border border-border bg-card")
        .children(
          h.div
            .class("flex flex-wrap items-center justify-between gap-4 p-5")
            .children(
              h.div(
                h.h2
                  .attr("id", "hello-heading")
                  .class("m-0 text-lg/[1.5]")
                  .children("Hello API"),
                h.code
                  .class("text-sm/[1.5] text-muted-foreground")
                  .children("GET /hello"),
              ),
              h.button
                .attr("type", "button")
                .class(
                  "min-h-11 cursor-pointer rounded-lg border border-transparent bg-primary px-4 py-2 font-sans text-base font-semibold text-primary-foreground enabled:hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ring disabled:cursor-progress disabled:opacity-65",
                )
                .onMount(EnableSend())
                .on("click", Message.ClickedSend())
                .disabled(sending || Model.guards.Hydrating(model))
                .children(sending ? "Sending…" : "Send request"),
            ),
          h.p
            .attr("role", "status")
            .class("m-0 wrap-anywhere border-t border-border px-5 py-4")
            .children(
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

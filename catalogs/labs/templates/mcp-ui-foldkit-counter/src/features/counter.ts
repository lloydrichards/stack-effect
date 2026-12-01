import {
  CounterHistory,
  CounterId,
  CounterState,
  InvalidCounterId,
} from "@repo/domain/Counter";
import { IncrementCounter } from "@repo/domain/CounterMcpApp";
import { Effect, Match, Option, Schema, Stream } from "effect";
import { Command, Subscription } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { taggedStruct as message } from "foldkit/schema";
import { counterError } from "../lib/counter-client";
import {
  loadCounters,
  saveCounter,
  upsertCounter,
} from "../lib/counter-history";
import type { Message as AppMessage, Model as AppModel } from "../main";
import {
  HostResource,
  type HostService,
  toolCalls,
} from "../mcp-app/host-resource";

export const Model = Schema.Struct({
  shown: Schema.Boolean,
  id: Schema.String,
  pending: Schema.Boolean,
  // Whether the user submitted during this host call, so its late result leaves the form alone.
  submitted: Schema.Boolean,
  // Counts host calls, so a result from a superseded submission is ignored.
  call: Schema.Int,
  status: Schema.String,
  counters: CounterHistory,
});
type Model = typeof Model.Type;

const StartedToolCall = message("StartedToolCall", { shown: Schema.Boolean });
const ReceivedToolResult = message("ReceivedToolResult", {
  shown: Schema.Boolean,
  result: Schema.Option(CounterState),
});
const InputChanged = message("InputChanged", { id: Schema.String });
const Submitted = message("Submitted");
const Incremented = message("Incremented", {
  call: Schema.Int,
  result: CounterState,
});
const Failed = message("Failed", { call: Schema.Int, error: Schema.String });
const CompletedSaveCounter = message("CompletedSaveCounter");
const Message = Schema.Union([
  StartedToolCall,
  ReceivedToolResult,
  InputChanged,
  Submitted,
  Incremented,
  Failed,
  CompletedSaveCounter,
]);
type Message = typeof Message.Type;

export const GotMessage = message("GotCounterMessage", { message: Message });

// The app page has no network access, so the form increments through the host.
const Increment = Command.define("IncrementCounter", {
  args: { id: Schema.String, call: Schema.Int },
  messages: [Incremented, Failed],
  execute: ({ id, call }) =>
    Effect.gen(function* () {
      const counterId = yield* CounterId.makeEffect(id).pipe(
        Effect.mapError((cause) => new InvalidCounterId({ cause })),
      );
      const host = yield* HostResource.get;
      return yield* host.callTool(IncrementCounter, { id: counterId });
    }).pipe(
      Effect.match({
        onSuccess: (result) => Incremented({ call, result }),
        onFailure: (failure) => Failed({ call, error: counterError(failure) }),
      }),
    ),
});

// Update saves only the current call's reply, so a superseded one never reaches the history.
const SaveCounter = Command.define("SaveCounter", {
  args: { result: CounterState },
  messages: [CompletedSaveCounter],
  execute: ({ result }) =>
    Effect.sync(() => saveCounter(result)).pipe(
      Effect.as(CompletedSaveCounter()),
    ),
});

type Update = readonly [
  Model,
  ReadonlyArray<Command.Command<Message, never, HostService>>,
];

export const init = (): Model => ({
  shown: false,
  id: "",
  pending: false,
  submitted: false,
  call: 0,
  status: "",
  counters: loadCounters(),
});

export const update = (model: Model, event: Message): Update =>
  Match.value(event).pipe(
    Match.withReturnType<Update>(),
    Match.tagsExhaustive({
      // A new call clears the form until its result seeds it with that counter.
      StartedToolCall: ({ shown }) => [
        {
          ...model,
          shown,
          id: "",
          pending: false,
          submitted: false,
          call: model.call + 1,
          status: "",
        },
        [],
      ],
      ReceivedToolResult: ({ shown, result }) =>
        Option.match(result, {
          onNone: () => [{ ...model, shown }, []],
          // A submission made during the host's call keeps its input and newer reply.
          onSome: (counter) =>
            model.submitted
              ? [{ ...model, shown }, []]
              : [
                  {
                    ...model,
                    shown,
                    id: counter.id,
                    status: `${counter.id}: ${counter.count}`,
                    counters: upsertCounter(model.counters, counter),
                  },
                  [],
                ],
        }),
      InputChanged: ({ id }) => [{ ...model, id }, []],
      Submitted: () =>
        model.pending || model.id === ""
          ? [model, []]
          : [
              {
                ...model,
                pending: true,
                submitted: true,
                status: "Incrementing…",
              },
              [Increment({ id: model.id, call: model.call })],
            ],
      Incremented: ({ call, result }) =>
        call !== model.call
          ? [model, []]
          : [
              {
                ...model,
                pending: false,
                status: `${result.id}: ${result.count}`,
                counters: upsertCounter(model.counters, result),
              },
              [SaveCounter({ result })],
            ],
      Failed: ({ call, error }) =>
        call !== model.call
          ? [model, []]
          : [{ ...model, pending: false, status: error }, []],
      CompletedSaveCounter: () => [model, []],
    }),
  );

const decodeResult = Schema.decodeUnknownOption(IncrementCounter.successSchema);

export const subscriptions = Subscription.make<
  AppModel,
  AppMessage,
  HostService
>()((entry) => ({
  counterToolCall: entry(
    { connected: Schema.Boolean },
    {
      modelToDependencies: (model) => ({
        connected: model.host._tag === "Connected",
      }),
      dependenciesToStream: ({ connected }) =>
        toolCalls(connected).pipe(
          Stream.map((call) => {
            const result = Option.flatMap(call, ({ result }) =>
              Option.flatMap(result, decodeResult),
            );
            // Without a tool name from the host, a result this tool can decode identifies the call.
            const shown = Option.exists(call, ({ name }) =>
              Option.match(name, {
                onSome: (name) => name === IncrementCounter.name,
                onNone: () => Option.isSome(result),
              }),
            );
            // The host publishes a call's input, then its result, so only a call without a result is new.
            const returned = Option.exists(call, ({ result }) =>
              Option.isSome(result),
            );
            return GotMessage({
              message: returned
                ? ReceivedToolResult({
                    shown,
                    // Another tool's result can decode as a counter, so only this tool's call counts.
                    result: shown ? result : Option.none(),
                  })
                : StartedToolCall({ shown }),
            });
          }),
        ),
    },
  ),
}));

export const view = <ParentMessage>(
  model: Model,
  toParent: (event: Message) => ParentMessage,
  h: HtmlBuilder<ParentMessage>,
): Html =>
  model.shown
    ? h.section(
        [
          h.Class("rounded-lg border bg-card p-6 text-card-foreground"),
          h.AriaLabel("Cluster counter"),
        ],
        [
          h.h2([h.Class("mb-4 font-semibold")], ["Cluster counter"]),
          h.form(
            [
              h.Class("flex flex-col gap-3"),
              h.OnSubmit(toParent(Submitted())),
            ],
            [
              h.label([h.For("counter-id")], ["Counter ID"]),
              h.input([
                h.Id("counter-id"),
                h.Class("rounded-md border bg-background p-2"),
                h.Value(model.id),
                h.Required(true),
                h.OnInput((id) => toParent(InputChanged({ id }))),
              ]),
              h.button(
                [
                  h.Type("submit"),
                  h.Class(
                    "rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50",
                  ),
                  h.Disabled(model.pending || model.id === ""),
                ],
                ["Increment counter"],
              ),
            ],
          ),
          h.p([h.Class("mt-4 break-all"), h.Role("status")], [model.status]),
          counterHistory(model.counters, h),
        ],
      )
    : h.empty;

const counterHistory = <ParentMessage>(
  counters: CounterHistory,
  h: HtmlBuilder<ParentMessage>,
): Html =>
  h.div(
    [],
    [
      h.h3([h.Class("mt-6 font-medium")], ["Counter history"]),
      h.p(
        [h.Class("mb-2 text-sm text-muted-foreground")],
        [
          "Last values seen by this browser. A counter can change on the server.",
        ],
      ),
      counters.length === 0
        ? h.p([h.Class("text-sm")], ["No counters yet."])
        : h.table(
            [h.AriaLabel("Counter history"), h.Class("w-full text-sm")],
            [
              h.thead(
                [],
                [
                  h.tr(
                    [],
                    [
                      h.th([h.Class("text-left")], ["Counter ID"]),
                      h.th([h.Class("text-right")], ["Last value"]),
                    ],
                  ),
                ],
              ),
              h.tbody(
                [],
                counters.map((counter) =>
                  h.tr(
                    [h.Class("border-t")],
                    [
                      h.th(
                        [h.Class("break-all py-2 pr-4 text-left font-medium")],
                        [counter.id],
                      ),
                      h.td(
                        [h.Class("py-2 text-right tabular-nums")],
                        [String(counter.count)],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
    ],
  );

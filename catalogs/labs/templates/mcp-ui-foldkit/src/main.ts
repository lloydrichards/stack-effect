import {
  Array as Arr,
  Effect,
  Match as M,
  Option,
  Schema as S,
  Stream,
} from "effect";
import {
  {{stack:#if noModule=mcp-ui-foldkit-counter}}type {{stack:/if}}Command,
  ManagedResource,
  type Runtime,
  Subscription,
} from "foldkit";
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import { taggedStruct as m } from "foldkit/schema";
import {
  connectHost,
  HostResource,
  type HostService,
  toolCalls,
} from "./mcp-app/host-resource";

const ToolCall = S.Struct({
  name: S.Option(S.String),
  result: S.Option(S.Unknown),
});

const Host = S.TaggedUnion({
  Connecting: {},
  Connected: { toolCall: S.Option(ToolCall) },
  Unavailable: {},
});

export const Model = S.Struct({
  host: Host,
});
export type Model = typeof Model.Type;

const ConnectedToHost = m("ConnectedToHost");
const ChangedToolCall = m("ChangedToolCall", { toolCall: S.Option(ToolCall) });
const FailedToConnect = m("FailedToConnect");

export const Message = S.Union([
  ConnectedToHost,
  ChangedToolCall,
  FailedToConnect,
]);
export type Message = typeof Message.Type;

export const init: Runtime.ApplicationInit<
  Model,
  Message,
  void,
  never,
  HostService
> = () => ({
  model: Model.make({
    host: Host.cases.Connecting.make({}),
  }),
});

export const update = (model: Model, message: Message) =>
  M.value(message).pipe(
    M.withReturnType<{
      model: Model;
      commands?: ReadonlyArray<Command.Command<Message, never, HostService>>;
    }>(),
    M.tagsExhaustive({
      ConnectedToHost: () => ({
        model: {
          ...model,
          host: Host.cases.Connected.make({ toolCall: Option.none() }),
        },
      }),
      ChangedToolCall: ({ toolCall }) => ({
        model: { ...model, host: Host.cases.Connected.make({ toolCall }) },
      }),
      FailedToConnect: () => ({
        model: { ...model, host: Host.cases.Unavailable.make({}) },
      }),
    }),
  );

// The runtime connects once at startup. A page opened outside an MCP Apps
// host reports that instead of crashing.
export const managedResources = ManagedResource.make<Model, Message>()(
  (entry) => ({
    host: entry(S.Option(S.Null), {
      resource: HostResource,
      modelToMaybeRequirements: () => Option.some(null),
      acquire: () => connectHost,
      release: () => Effect.void,
      onAcquired: () => ConnectedToHost(),
      onAcquireError: () => FailedToConnect(),
      onReleased: () => FailedToConnect(),
    }),
  }),
);

const hostSubscriptions = Subscription.make<Model, Message, HostService>()(
  (entry) => ({
    toolCall: entry(
      { connected: S.Boolean },
      {
        modelToDependencies: (model) => ({
          connected: model.host._tag === "Connected",
        }),
        dependenciesToStream: ({ connected }) =>
          toolCalls(connected).pipe(
            Stream.map((toolCall) => ChangedToolCall({ toolCall })),
          ),
      },
    ),
  }),
);

// View modules add their own subscriptions here.
export const subscriptions = Subscription.aggregate(hostSubscriptions);

// The host sends structured content as JSON, so it always encodes back.
const encodeResult = S.encodeOption(
  S.fromJsonString(S.Unknown, { space: 2 }),
);

const note = (h: HtmlBuilder<Message>, text: string) =>
  h.p([h.Class("text-muted-foreground text-sm")], [text]);

// Shows a call that no view module renders.
const toolCallView = (
  h: HtmlBuilder<Message>,
  toolCall: Option.Option<typeof ToolCall.Type>,
): Html =>
  Option.match(
    Option.filter(
      toolCall,
      ({ name, result }) => Option.isSome(name) || Option.isSome(result),
    ),
    {
      onNone: () => note(h, "Waiting for the host to call a tool."),
      onSome: ({ name, result }) =>
        h.section(
          [h.Class("flex flex-col gap-2 rounded-lg border border-border p-4")],
          [
            h.h2(
              [h.Class("font-semibold text-sm")],
              [Option.getOrElse(name, () => "Unnamed tool")],
            ),
            Option.match(Option.flatMap(result, encodeResult), {
              onNone: () => note(h, "Waiting for the tool result."),
              onSome: (json) =>
                h.pre([h.Class("overflow-x-auto bg-muted p-2 text-xs")], [json]),
            }),
          ],
        ),
    },
  );

export const view = (model: Model, h: HtmlBuilder<Message>): Document => {
  // View modules add their views here.
  const views = Array.of<Html>();

  return {
    title: "{{stack:targetName}}",
    body: h.main(
      [h.Class("flex flex-col gap-4 bg-background p-4 text-foreground")],
      [
        M.valueTags(model.host, {
          Connecting: () => note(h, "Connecting to the host."),
          // A view module renders its own tool's call, so the readout covers the rest.
          Connected: ({ toolCall }) =>
            Arr.some(views, (view) => view !== h.empty)
              ? h.empty
              : toolCallView(h, toolCall),
          Unavailable: () =>
            h.p(
              [h.Class("text-destructive text-sm")],
              ["Open this page from an MCP host that supports MCP Apps."],
            ),
        }),
        ...views,
      ],
    ),
  };
};

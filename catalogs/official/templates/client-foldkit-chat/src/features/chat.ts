import {
  ChatId,
  ChatMessage,
  ChatStepLimit,
  ChatStreamPart,
  MessageSegment,
  type ToolCall,
} from "@repo/domain/Chat";
{{stack:#if module=client-foldkit-chat-telemetry}}import { observeChatStream } from "@repo/observability/Chat";
{{stack:/if}}import {
  Array as Arr,
  String as Str,
  Effect,
  Match,
  Option,
  Schema,
  Stream,
} from "effect";
import { Command, Subscription } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { taggedStruct as m } from "foldkit/schema";
import { modifyFields as evo } from "foldkit/struct";
import { ChatClient } from "../services/chat-client";

const ChatHistoryEntry = Schema.Struct({
  role: Schema.Literals(["user", "assistant", "system"]),
  content: Schema.String,
  segments: Schema.Option(Schema.Array(MessageSegment)),
});

const ChatState = Schema.TaggedUnion({
  Idle: {},
  Starting: {},
  Streaming: { chatId: ChatId },
  Complete: { chatId: ChatId },
  Error: { chatId: Schema.Option(ChatId), message: Schema.String },
});

type ChatState = typeof ChatState.Type;

const sessionId = Match.typeTags<ChatState>()({
  Idle: () => Option.none<ChatId>(),
  Starting: () => Option.none<ChatId>(),
  Streaming: ({ chatId }) => Option.some(chatId),
  Complete: ({ chatId }) => Option.some(chatId),
  Error: ({ chatId }) => chatId,
});

export const Model = Schema.Struct({
  chatInput: Schema.String,
  chatHistory: Schema.Array(ChatHistoryEntry),
  chatState: ChatState,
  chatSegments: Schema.Array(MessageSegment),
  chatReasoning: Schema.Option(Schema.String),
  reachedStepLimit: Schema.Boolean,
});

export type Model = typeof Model.Type;

export const UpdatedChatInput = m("UpdatedChatInput", { value: Schema.String });
export const SubmittedChatMessage = m("SubmittedChatMessage");
export const StartedChat = m("StartedChat", { chatId: ChatId });
export const FailedStartChat = m("FailedStartChat", { error: Schema.String });

export const ReceivedChatPart = m("ReceivedChatPart", {
  part: ChatStreamPart,
});

export const FailedChatStream = m("FailedChatStream", { error: Schema.String });

export const Message = Schema.Union([
  UpdatedChatInput,
  SubmittedChatMessage,
  StartedChat,
  FailedStartChat,
  ReceivedChatPart,
  FailedChatStream,
]);

export type Message = typeof Message.Type;

export const GotMessage = m("GotChatMessage", { message: Message });

export const init = (): readonly [
  Model,
  ReadonlyArray<Command.Command<Message>>,
] => [
  {
    chatInput: "",
    chatHistory: [],
    chatState: ChatState.cases.Idle.make({}),
    reachedStepLimit: false,
    chatSegments: [],
    chatReasoning: Option.none(),
  },
  [],
];

const applyChatPart = (model: Model, part: ChatStreamPart): Model => {
  if (model.chatState._tag !== "Streaming") return model;

  const { chatId } = model.chatState;

  const segments = model.chatSegments;

  return ChatStreamPart.match(part, {
    text: ({ delta }): Model => {
      const last = segments[segments.length - 1];

      if (last?._tag === "text") {
        return evo(model, {
          chatSegments: () => [
            ...segments.slice(0, -1),
            MessageSegment.cases.text.make({
              content: last.content + delta,
              isComplete: true,
            }),
          ],
        });
      }

      return evo(model, {
        chatSegments: () => [
          ...segments,
          MessageSegment.cases.text.make({ content: delta, isComplete: true }),
        ],
      });
    },
    reasoning: ({ delta }): Model =>
      evo(model, {
        chatReasoning: (previous) =>
          Option.some(Option.getOrElse(previous, () => "") + delta),
      }),
    "tool-start": ({ id, name, input }): Model =>
      evo(model, {
        chatSegments: () => [
          ...segments,
          MessageSegment.cases["tool-call"].make({
            tool: {
              id,
              name,
              status: "running",
              ...(input === undefined ? {} : { input }),
            },
          }),
        ],
      }),
    "tool-success": ({ id, output }): Model =>
      evo(model, {
        chatSegments: () =>
          Arr.map(segments, (seg) =>
            seg._tag === "tool-call" && seg.tool.id === id
              ? {
                  ...seg,
                  tool: {
                    ...seg.tool,
                    status: "complete",
                    result: output,
                  },
                }
              : seg,
          ),
      }),
    "tool-failure": ({ id, error }): Model =>
      evo(model, {
        chatSegments: () =>
          Arr.map(segments, (seg) =>
            seg._tag === "tool-call" && seg.tool.id === id
              ? {
                  ...seg,
                  tool: {
                    ...seg.tool,
                    status: "failed",
                    result: error,
                  },
                }
              : seg,
          ),
      }),
    finish: ({ reason }) =>
      evo(model, {
        chatHistory: (prev) => [
          ...prev,
          {
            role: "assistant",
            content: extractTextFromSegments(model.chatSegments),
            segments: Option.some([...model.chatSegments]),
          },
        ],
        chatSegments: () => [],
        chatReasoning: () => Option.none(),
        reachedStepLimit: () => reason === ChatStepLimit.reason,
        chatState: () => ChatState.cases.Complete.make({ chatId }),
      }),
    error: ({ message }): Model =>
      evo(model, {
        chatState: () =>
          ChatState.cases.Error.make({ chatId: Option.some(chatId), message }),
      }),
  });
};

const extractTextFromSegments = (
  segments: ReadonlyArray<MessageSegment>,
): string =>
  Arr.join(
    Arr.map(
      Arr.filter(
        segments,
        (seg): seg is MessageSegment & { _tag: "text" } => seg._tag === "text",
      ),
      (seg) => seg.content,
    ),
    "",
  );

export const update = (
  model: Model,
  message: Message,
): readonly [Model, ReadonlyArray<Command.Command<Message>>] => {
  return Match.valueTags(message, {
    UpdatedChatInput: ({ value }) =>
      [evo(model, { chatInput: () => value }), []] as const,
    SubmittedChatMessage: () => {
      const trimmed = Str.trim(model.chatInput);

      if (
        trimmed === "" ||
        model.chatState._tag === "Starting" ||
        model.chatState._tag === "Streaming"
      ) {
        return [model, []] as const;
      }

      const chatId = sessionId(model.chatState);

      const nextHistory = [
        ...model.chatHistory,
        ChatHistoryEntry.make({
          role: "user",
          content: trimmed,
          segments: Option.none(),
        }),
      ];

      return [
        evo(model, {
          chatInput: () => "",
          reachedStepLimit: () => false,
          chatHistory: () => nextHistory,
          chatState: () =>
            Option.match(chatId, {
              onNone: () => ChatState.cases.Starting.make({}),
              onSome: (chatId) => ChatState.cases.Streaming.make({ chatId }),
            }),
          chatSegments: () => [],
          chatReasoning: () => Option.none(),
        }),
        Option.isNone(chatId) ? [StartChat({})] : [],
      ] as const;
    },
    StartedChat: ({ chatId }) =>
      model.chatState._tag === "Starting"
        ? ([
            evo(model, {
              chatState: () => ChatState.cases.Streaming.make({ chatId }),
            }),
            [],
          ] as const)
        : ([model, []] as const),
    FailedStartChat: ({ error }) =>
      model.chatState._tag === "Starting"
        ? ([
            evo(model, {
              chatState: () =>
                ChatState.cases.Error.make({
                  chatId: Option.none(),
                  message: error,
                }),
            }),
            [],
          ] as const)
        : ([model, []] as const),
    ReceivedChatPart: ({ part }) => [applyChatPart(model, part), []] as const,
    FailedChatStream: ({ error }) =>
      model.chatState._tag === "Streaming"
        ? ([
            evo(model, {
              chatState: () =>
                ChatState.cases.Error.make({
                  chatId: sessionId(model.chatState),
                  message: error,
                }),
            }),
            [],
          ] as const)
        : ([model, []] as const),
  });
};

export const StartChat = Command.define("StartChat", {
  args: {},
  messages: [StartedChat, FailedStartChat],
  execute: Effect.fnUntraced(
    function* () {
      const client = yield* ChatClient;
      const { chatId } = yield* client.chat_start();

      return StartedChat({ chatId });
    },
    Effect.orElseSucceed(() =>
      FailedStartChat({ error: "Failed to start chat" }),
    ),
{{stack:#if effectOxlint}}    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- The Foldkit command owns its runtime dependencies.
{{stack:/if}}    Effect.provide(ChatClient.layer),
  ),
});

export const subscriptions = Subscription.make<Model, Message>()((entry) => ({
  chatStream: entry(
    {
      turn: Schema.Option(
        Schema.Struct({
          chatId: ChatId,
          messages: Schema.Array(ChatMessage),
        }),
      ),
    },
    {
      modelToDependencies: (model) => ({
        turn:
          model.chatState._tag === "Streaming"
            ? Option.some({
                chatId: model.chatState.chatId,
                messages: Arr.map(model.chatHistory, ({ role, content }) => ({
                  role,
                  content,
                })),
              })
            : Option.none(),
      }),
      dependenciesToStream: ({ turn }) =>
        Option.match(turn, {
          onNone: () => Stream.empty,
          onSome: ({ chatId, messages }) =>
            Effect.gen(function* () {
              const client = yield* ChatClient;

              return client.chat_ask({ chatId, messages }).pipe(
{{stack:#if module=client-foldkit-chat-telemetry}}                observeChatStream("foldkit"),
{{stack:/if}}                Stream.concat(
                  Stream.make(
                    ChatStreamPart.cases.error.make({
                      message:
                        "Chat stream ended before the assistant finished.",
                      recoverable: true,
                    }),
                  ),
                ),
                Stream.takeUntil(
                  (part) => part._tag === "finish" || part._tag === "error",
                ),
                Stream.map((part) => ReceivedChatPart({ part })),
              );
            }).pipe(
              Stream.unwrap,
              Stream.provide(ChatClient.layer),
              Stream.catch(() =>
                Stream.make(FailedChatStream({ error: "Chat stream failed" })),
              ),
            ),
        }),
    },
  ),
}));

export const view = <ParentMessage>(
  model: Model,
  toParentMessage: (message: Message) => ParentMessage,
  h: HtmlBuilder<ParentMessage>,
): Html => {
  const isStreaming = model.chatState._tag === "Streaming";
  const isDisabled = isStreaming || model.chatState._tag === "Starting";

  return h.div(
    [
      h.Class(
        "rounded-lg border bg-card text-card-foreground shadow-sm h-full w-full flex flex-col",
      ),
    ],
    [
      h.div(
        [
          h.Class(
            "flex flex-col space-y-1.5 p-6 border-b border-border flex-row items-center justify-between",
          ),
        ],
        [
          h.h3(
            [h.Class("font-semibold leading-none tracking-tight")],
            ["Chat (RPC)"],
          ),
          h.div(
            [h.Class("flex gap-2")],
            [
              ...Option.match(sessionId(model.chatState), {
                onNone: (): Array<Html> => [],
                onSome: (chatId) => [
                  h.span(
                    [
                      h.Class(
                        "inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[0.65rem] text-muted-foreground",
                      ),
                    ],
                    [chatId],
                  ),
                ],
              }),
              ...(isDisabled
                ? [
                    h.span(
                      [
                        h.Class(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold border-border bg-secondary text-[0.65rem] uppercase tracking-[0.2em] text-secondary-foreground",
                        ),
                      ],
                      [isStreaming ? "Streaming" : "Starting"],
                    ),
                  ]
                : []),
              ...Option.match(model.chatReasoning, {
                onNone: (): Array<Html> => [],
                onSome: (reasoning) => [
                  h.span(
                    [
                      h.Class(
                        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold border-border bg-secondary text-[0.65rem] uppercase tracking-[0.2em] text-secondary-foreground",
                      ),
                    ],
                    [`Reasoning: ${reasoning}`],
                  ),
                ],
              }),
              ...(model.chatState._tag === "Error"
                ? [
                    h.span(
                      [
                        h.Class(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold bg-destructive text-destructive-foreground text-[0.65rem] uppercase tracking-[0.2em]",
                        ),
                      ],
                      ["Error"],
                    ),
                  ]
                : []),
            ],
          ),
        ],
      ),
      h.div(
        [h.Class("flex-1 min-h-0 overflow-y-auto px-4")],
        [
          h.div(
            [h.Class("space-y-4 py-4")],
            [
              ...emptyStateView(h, model),
              ...historyView(h, model),
              ...streamingSegmentsView(h, model),
              ...reasoningView(h, model),
              ...(model.reachedStepLimit
                ? [h.p([], [ChatStepLimit.message])]
                : []),
              ...errorView(h, model),
            ],
          ),
        ],
      ),
      h.div(
        [h.Class("flex items-center p-6 border-t border-border")],
        [
          h.form(
            [
              h.Class("flex w-full gap-2"),
              h.OnSubmit(toParentMessage(SubmittedChatMessage())),
            ],
            [
              h.input([
                h.Type("text"),
                h.Value(model.chatInput),
                h.Placeholder("Send a message"),
                h.OnInput((value) =>
                  toParentMessage(UpdatedChatInput({ value })),
                ),
                h.Class(
                  "flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                ),
                ...(isDisabled ? [h.Disabled(true)] : []),
              ]),
              h.button(
                [
                  h.Class(
                    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2",
                  ),
                  h.OnClick(toParentMessage(SubmittedChatMessage())),
                  ...(isDisabled || Str.trim(model.chatInput) === ""
                    ? [h.Disabled(true)]
                    : []),
                ],
                ["Send"],
              ),
            ],
          ),
        ],
      ),
    ],
  );
};

const emptyStateView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  model: Model,
): Array<Html> => {
  if (model.chatHistory.length > 0 || model.chatSegments.length > 0) return [];

  return [
    h.div(
      [
        h.Class(
          "flex flex-col items-start gap-2 rounded-none border border-border bg-muted/50 px-4 py-6 text-xs text-muted-foreground",
        ),
      ],
      [
        h.p(
          [h.Class("text-[0.65rem] uppercase tracking-[0.28em]")],
          ["Empty channel"],
        ),
        h.p(
          [h.Class("text-xs text-foreground")],
          ["Start with a clear request."],
        ),
      ],
    ),
  ];
};

const historyView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  model: Model,
): Array<Html> =>
  Arr.map(model.chatHistory, (msg) =>
    msg.role === "user"
      ? h.div(
          [h.Class("flex w-full flex-col gap-2 items-end mb-8")],
          [
            h.div(
              [
                h.Class(
                  "max-w-[85%] rounded-none border border-primary/40 bg-primary px-4 py-2 text-xs text-primary-foreground shadow-xs whitespace-break-spaces",
                ),
              ],
              [msg.content],
            ),
          ],
        )
      : h.div(
          [h.Class("flex w-full flex-col gap-2 items-start")],
          Option.match(msg.segments, {
            onNone: () => [
              h.div([h.Class("w-full py-2 text-xs")], [msg.content]),
            ],
            onSome: (segs) => segmentsView(h, segs),
          }),
        ),
  );

const streamingSegmentsView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  model: Model,
): Array<Html> => {
  if (model.chatSegments.length === 0) return [];

  if (model.chatState._tag !== "Streaming") return [];

  return [
    h.div(
      [h.Class("flex w-full flex-col gap-2 items-start")],
      segmentsView(h, [...model.chatSegments]),
    ),
  ];
};

const segmentsView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  segments: ReadonlyArray<MessageSegment>,
): Array<Html> =>
  Arr.map(segments, (segment) =>
    segment._tag === "text"
      ? h.div(
          [h.Class("w-full py-2 text-xs whitespace-pre-wrap")],
          [segment.content],
        )
      : toolCallView(h, segment.tool),
  );

const TOOL_STATUS_ICON = {
  running: "...",
  complete: "ok",
  failed: "!!",
} satisfies Record<ToolCall["status"], string>;

const TOOL_STATUS_BADGE = {
  running: "bg-secondary text-secondary-foreground",
  complete: "bg-primary text-primary-foreground",
  failed: "bg-destructive text-destructive-foreground",
} satisfies Record<ToolCall["status"], string>;

const toolCallView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  tool: ToolCall,
): Html =>
  h.div(
    [
      h.Class(
        "w-full rounded-none border border-border bg-muted/50 px-3 py-2 text-xs",
      ),
    ],
    [
      h.div(
        [h.Class("flex items-center gap-2")],
        [
          h.span(
            [h.Class("font-mono text-muted-foreground")],
            [TOOL_STATUS_ICON[tool.status]],
          ),
          h.span([h.Class("font-medium")], [tool.name]),
          h.span(
            [
              h.Class(
                `inline-flex items-center rounded-full border px-2.5 py-0.5 text-[0.6rem] font-semibold ${TOOL_STATUS_BADGE[tool.status]}`,
              ),
            ],
            [tool.status],
          ),
        ],
      ),
      ...(tool.result
        ? [
            h.div(
              [h.Class("mt-1 text-muted-foreground truncate max-w-full")],
              [Str.slice(tool.result, 0, 200)],
            ),
          ]
        : []),
    ],
  );

const reasoningView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  model: Model,
): Array<Html> =>
  Option.match(model.chatReasoning, {
    onNone: () => [],
    onSome: (reasoning) => [
      h.div(
        [h.Class("flex w-full flex-col gap-2 items-start")],
        [
          h.div(
            [
              h.Class(
                "inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[0.65rem] font-medium uppercase tracking-[0.2em] text-muted-foreground",
              ),
            ],
            [`Reasoning: ${reasoning}`],
          ),
        ],
      ),
    ],
  });

const errorView = <ParentMessage>(
  h: HtmlBuilder<ParentMessage>,
  model: Model,
): Array<Html> =>
  Option.match(
    model.chatState._tag === "Error"
      ? Option.some(model.chatState.message)
      : Option.none(),
    {
      onNone: () => [],
      onSome: (error) => [
        h.div(
          [
            h.Class(
              "text-destructive text-xs p-3 border border-destructive/40 bg-destructive/10 rounded-none",
            ),
          ],
          [
            h.div(
              [h.Class("flex items-start gap-2")],
              [h.span([h.Class("font-medium text-foreground")], [error])],
            ),
          ],
        ),
      ],
    },
  );

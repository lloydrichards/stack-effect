import {
  ChatPreparationError,
  ChatStreamPart,
  type ChatFailure,
  type ChatMessage,
} from "@repo/domain/Chat";
import {
  Array as Arr,
  Cause,
  Context,
  Effect,
  Layer,
  Option,
  Queue,
  Schema,
  Stream,
} from "effect";
import {
  Chat,
  type LanguageModel,
  Prompt,
  Toolkit,
  type Tool,
} from "effect/ai";
import { ThinkToolkit, ThinkToolkitHandlers } from "../toolkits/ThinkToolkit";
import { chatEvents{{stack:#if telemetryMetrics}}, observeChatToolkit{{stack:/if}}{{stack:#if telemetryEnabled}}, observeChatTurn{{stack:/if}} } from "../workflow/MailboxEvents";

{{stack:#if telemetryEnabled}}export { observeChatTurn };

{{stack:/if}}

const MAX_STEPS = 12;

// NOTE: Catalog composition appends additional toolkits to this merge call.
export const ChatToolkit = Toolkit.merge(ThinkToolkit);

// NOTE: Catalog composition appends additional toolkit layers to this merge call.
export const ChatToolkitHandlers = Layer.mergeAll(ThinkToolkitHandlers);

export const chatPrompt = (
  messages: ReadonlyArray<ChatMessage>,
  {
    resources = [],
    prompt = [],
    input = [],
  }: {
    resources?: ReadonlyArray<ChatMessage>;
    prompt?: ReadonlyArray<ChatMessage>;
    input?: ReadonlyArray<ChatMessage>;
  } = {},
): Prompt.Prompt => {
  const index =
    messages.at(-1)?.role === "user" ? messages.length - 1 : messages.length;

  return Prompt.fromMessages(
    Arr.map(
      [
        ...messages.slice(0, index),
        ...resources,
        ...prompt,
        ...input,
        ...messages.slice(index),
      ],
      (message) =>
        message.role === "system"
          ? Prompt.systemMessage({ content: message.content })
          : Prompt.makeMessage(message.role, {
              content: [Prompt.textPart({ text: message.content })],
            }),
    ),
  );
};

const failureReason = <E>(cause: Cause.Cause<E>): ChatFailure | undefined => {
  const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

  if (Schema.is(ChatPreparationError)(failure)) return failure.reason;

  if (failure instanceof Error) {
    return { code: "remote-failure", message: failure.message };
  }

  return undefined;
};

export const chatErrorPart = Effect.fn("AiChatService.chatErrorPart")(
  function* <E>(cause: Cause.Cause<E>) {
    if (Cause.hasInterruptsOnly(cause)) return yield* Effect.interrupt;

    const reason = failureReason(cause);

    yield* Effect.logError("Chat generation failed", cause){{stack:#if telemetryLogs}}.pipe(
      Effect.annotateLogs({ failureCode: reason?.code ?? "unknown" }),
    ){{stack:/if}};

    return ChatStreamPart.cases.error.make({
      message: reason?.message ?? "Chat generation failed",
      recoverable: reason?.code === "invalid-input",
      reason,
    });
  },
);

const defaultPrompt = Prompt.fromMessages([
  Prompt.systemMessage({
    content:
      "You are a helpful general assistant. Use tools when appropriate. Be concise and direct.",
  }),
]);

const streamWithToolkit = <Tools extends Record<string, Tool.Any>>(
  input: Prompt.RawInput,
  toolkit: Toolkit.WithHandler<Tools>,
) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const session = yield* Chat.empty;
      const prompt = Prompt.concat(defaultPrompt, input);

      return chatEvents(
        session.streamText({ prompt, toolkit{{stack:#if telemetryMetrics}}: observeChatToolkit(toolkit){{stack:/if}}, maxSteps: MAX_STEPS }),
        MAX_STEPS,
      );
    }),
  ).pipe(
{{stack:#if telemetryEnabled}}    observeChatTurn,
{{stack:/if}}{{stack:#if noTelemetry}}    Stream.withSpan("AiChatService.generation"),
{{stack:/if}}
    Stream.catchCause((cause) => Stream.fromEffect(chatErrorPart(cause))),
  );

type ChatTools = Record<string, Tool.Any>;

type ChatRequirements<Tools extends ChatTools> =
  | LanguageModel.LanguageModel
  | LanguageModel.ExtractServices<{
      toolkit: Toolkit.WithHandler<Tools>;
    }>;

export class AiChatService extends Context.Service<
  AiChatService,
  {
    readonly stream: <Tools extends ChatTools = {}>(input: {
      prompt: Prompt.RawInput;
      toolkit?: Toolkit.WithHandler<Tools> | undefined;
    }) => Stream.Stream<ChatStreamPart, never, ChatRequirements<Tools>>;
    readonly chat: <Tools extends ChatTools = {}>(
      prompt: Prompt.RawInput,
      toolkit?: Toolkit.WithHandler<Tools>,
    ) => Effect.Effect<
      Queue.Queue<ChatStreamPart, Cause.Done>,
      never,
      ChatRequirements<Tools>
    >;
    readonly toolkit: Toolkit.WithHandler<typeof ChatToolkit.tools>;
  }
>()("AiChatService") {
  static readonly layer = Layer.effect(
    AiChatService,
    Effect.gen(function* () {
      const localToolkit = yield* ChatToolkit;

      const stream = <Tools extends Record<string, Tool.Any> = {}>({
        prompt,
        toolkit,
      }: {
        prompt: Prompt.RawInput;
        toolkit?: Toolkit.WithHandler<Tools> | undefined;
      }) =>
        toolkit === undefined
          ? streamWithToolkit(prompt, localToolkit)
          : streamWithToolkit(prompt, toolkit);

      // Existing queue consumers retain ownership through their calling fiber.
      const chat = Effect.fn("AiChatService.chat")(function* <
        Tools extends Record<string, Tool.Any> = {},
      >(prompt: Prompt.RawInput, toolkit?: Toolkit.WithHandler<Tools>) {
        const queue = yield* Queue.bounded<ChatStreamPart, Cause.Done>(16);
        yield* stream({ prompt, toolkit }).pipe(
          Stream.runForEach((part) => Queue.offer(queue, part)),
          Effect.ensuring(Queue.end(queue)),
          Effect.forkChild({ startImmediately: true }),
        );

        return queue;
      });

      return AiChatService.of({ stream, chat, toolkit: localToolkit });
    }),
  ).pipe(Layer.provide(ChatToolkitHandlers));
}

import {
  type ChatId,
  type ChatMessage,
  ChatResponse,
  ChatStreamPart,
  MessageSegment,
  type ToolCall,
} from "@repo/domain/Chat";
{{stack:#if module=client-react-chat-telemetry}}import { observeChatStream } from "@repo/observability/Chat";
{{stack:/if}}import { Array as Arr, Effect, Predicate, Stream } from "effect";
import type { Atom as AtomType } from "effect/reactivity";
import { runtime } from "../atom";
import { ChatRpcClient } from "../chat-rpc-client";

export const chatStartAtom: AtomType.AtomResultFn<
  void,
  { chatId: ChatId },
  unknown
> = runtime.fn(() =>
  Effect.gen(function* () {
    const rpc = yield* ChatRpcClient;

    return yield* rpc.client.chat_start();
  }),
);

export const accumulateChatResponse = (
  state: ChatResponse,
  part: ChatStreamPart,
): ChatResponse =>
  ChatStreamPart.match(part, {
    text: (part): ChatResponse => {
      const currentSegments = ChatResponse.guards.initial(state)
        ? []
        : state.segments;

      const lastSegment = currentSegments[currentSegments.length - 1];

      const reasoning = Predicate.isTagged(state, "streaming")
        ? state.reasoning
        : undefined;

      if (MessageSegment.guards.text(lastSegment)) {
        return ChatResponse.cases.streaming.make({
          segments: [
            ...currentSegments.slice(0, -1),
            MessageSegment.cases.text.make({
              content: lastSegment.content + part.delta,
              isComplete: true,
            }),
          ],
          reasoning,
        });
      }

      return ChatResponse.cases.streaming.make({
        segments: [
          ...currentSegments,
          MessageSegment.cases.text.make({
            content: part.delta,
            isComplete: true,
          }),
        ],
        reasoning,
      });
    },

    reasoning: (part): ChatResponse => {
      const currentSegments = ChatResponse.guards.initial(state)
        ? []
        : state.segments;

      return ChatResponse.cases.streaming.make({
        segments: currentSegments,
        reasoning:
          (Predicate.isTagged(state, "streaming")
            ? (state.reasoning ?? "")
            : "") + part.delta,
      });
    },

    "tool-start": (part): ChatResponse => {
      const currentSegments = ChatResponse.guards.initial(state)
        ? []
        : state.segments;

      const tool = {
        id: part.id,
        name: part.name,
        status: "running",
      } satisfies ToolCall;

      return ChatResponse.cases.streaming.make({
        segments: [
          ...currentSegments,
          MessageSegment.cases["tool-call"].make({
            tool:
              part.input === undefined ? tool : { ...tool, input: part.input },
          }),
        ],
        reasoning: Predicate.isTagged(state, "streaming")
          ? state.reasoning
          : undefined,
      });
    },

    "tool-success": (part): ChatResponse =>
      updateToolResult(state, {
        id: part.id,
        status: "complete",
        result: part.output,
      }),

    "tool-failure": (part): ChatResponse =>
      updateToolResult(state, {
        id: part.id,
        status: "failed",
        result: part.error,
      }),

    finish: (part): ChatResponse => {
      const segments = Predicate.isTagged(state, "streaming")
        ? state.segments
        : [];

      return ChatResponse.cases.complete.make({
        segments,
        usage: part.usage,
        finishReason: part.reason,
      });
    },

    error: (part): ChatResponse => {
      const segments = Predicate.isTagged(state, "streaming")
        ? state.segments
        : [];

      return ChatResponse.cases.error.make({
        segments,
        error: {
          message: part.message,
          recoverable: part.recoverable,
          reason: part.reason,
        },
      });
    },
  });

const updateToolResult = (
  state: ChatResponse,
  update: {
    id: string;
    status: ToolCall["status"];
    result: string;
  },
): ChatResponse => {
  if (!Predicate.isTagged(state, "streaming")) return state;

  return {
    ...state,
    segments: Arr.map(state.segments, (seg) =>
      MessageSegment.guards["tool-call"](seg) && seg.tool.id === update.id
        ? {
            ...seg,
            tool: {
              ...seg.tool,
              status: update.status,
              result: update.result,
            },
          }
        : seg,
    ),
  };
};

export const chatAtom: AtomType.AtomResultFn<
  { chatId: ChatId; messages: ReadonlyArray<ChatMessage> },
  ChatResponse,
  unknown
> = runtime.fn(({ chatId, messages }) => {
  return Stream.unwrap(
    Effect.gen(function* () {
      const rpc = yield* ChatRpcClient;

      return rpc.client.chat_ask({ chatId, messages });
    }),
  ).pipe(
{{stack:#if module=client-react-chat-telemetry}}    observeChatStream("react"),
{{stack:/if}}    Stream.tapError((error) => Effect.logError("Chat stream failed", error)),
    Stream.scan(
      () => ChatResponse.cases.initial.make({}),
      accumulateChatResponse,
    ),
    Stream.drop(1),
    Stream.catch(() =>
      Stream.make(
        ChatResponse.cases.error.make({
          segments: [],
          error: { message: "Chat stream failed", recoverable: false },
        }),
      ),
    ),
  );
});

import type { ChatMessage } from "@repo/domain/Chat";
import type { ChatTurnOptions } from "@repo/domain/ChatTurnOptions";
import { Data, Effect } from "effect";
import type { Command } from "effect/cli";

export type ChatCommandAction = Data.TaggedEnum<{
  handled: {};
  chat: {
    turnOptions?: ChatTurnOptions;
    inputMessages?: ReadonlyArray<ChatMessage>;
    providesInput?: boolean;
  };
}>;

export const ChatCommandAction = Data.taggedEnum<ChatCommandAction>();

export type ChatCommandConfiguration<
  Config extends Command.Command.Config,
  R = never,
> = {
  readonly flags: Config;
  readonly resolve: (
    options: Command.Command.Config.InferValue<Config>,
    mode: "ask" | "chat",
  ) => Effect.Effect<ChatCommandAction, Error, R>;
};

export const defaultChatCommandConfiguration: ChatCommandConfiguration<{}> = {
  flags: {},
  resolve: () => Effect.succeed(ChatCommandAction.chat({})),
};

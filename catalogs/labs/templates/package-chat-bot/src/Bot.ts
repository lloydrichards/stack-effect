import { Array as Arr, Effect, String } from "effect";
import { Chat, type ChatMessage, type ChatThread } from "effect/chat";

/** Post the bot's response to a message admitted by an integration. */
export const reply = Effect.fn("ChatBot.reply")(function* (
  thread: ChatThread.ChatThread,
  message: ChatMessage.ChatMessage,
) {
  const botMentions = Arr.filter(
    message.mentions,
    (mention) => mention.isSelf,
  ).sort((left, right) => right.start - left.start);

  const text = String.trim(
    Arr.reduce(
      botMentions,
      message.text,
      (text, mention) =>
        String.slice(text, 0, mention.start) + String.slice(text, mention.end),
    ),
  );

  const markdown =
    String.toLowerCase(text) === "ping" ? "pong" : "Say `ping` to try the bot.";

  const chat = yield* Chat.Chat;
  yield* chat.post(thread, { markdown });
});

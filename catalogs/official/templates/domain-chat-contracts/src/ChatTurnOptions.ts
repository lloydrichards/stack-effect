import { ChatPreparationError } from "./Chat";
import { Array as Arr, Record as Rec, Effect, Schema } from "effect";

export const ChatTurnOptions = Schema.Struct({});

export type ChatTurnOptions = typeof ChatTurnOptions.Type;

export const chatTurnOptionKeys = (
  ...keys: ReadonlyArray<keyof ChatTurnOptions>
) => keys;

export class UnsupportedChatTurnOption extends Schema.TaggedError<
  UnsupportedChatTurnOption,
  { readonly brand: unique symbol }
>()("UnsupportedChatTurnOption", { message: Schema.String }) {}

export const validateChatTurnOptions = Effect.fnUntraced(
  function* (
    options: ChatTurnOptions,
    supported: ReadonlyArray<keyof ChatTurnOptions>,
  ) {
    const decoded = yield* Schema.decodeEffect(ChatTurnOptions, {
      onExcessProperty: "error",
    })(options);

    const unsupported = Arr.filter(
      Rec.keys<string, unknown>(decoded),
      (key) => !Arr.some(supported, (name) => name === key),
    );

    if (unsupported.length > 0)
      return yield* new UnsupportedChatTurnOption({
        message: `Unsupported chat options: ${Arr.join(unsupported, ", ")}`,
      });
  },
  Effect.mapError(
    (error) =>
      new ChatPreparationError({
        reason: {
          code: "invalid-input",
          message: error.message,
          source: "chat-options",
        },
      }),
  ),
);

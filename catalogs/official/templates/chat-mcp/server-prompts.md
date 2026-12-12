## Select a prompt through the chat API

Call `prompts_list` on `/chat-prompts-rpc` to discover a prompt's name and arguments. Use `@repo/domain/McpPromptRpc` with the HTTP RPC client and NDJSON serialization for this route. Pass your selection to `chat_ask` on `/chat-rpc`. This example uses a `hello` prompt with a `name` argument.

```ts
const ask = Effect.gen(function* () {
  const { chatId } = yield* chatClient.chat_start();
  yield* chatClient
    .chat_ask({
      chatId,
      messages: [],
      options: { prompt: { name: "hello", arguments: { name: "Ada" } } },
    })
    .pipe(Stream.runForEach(handleChatPart));
});
```

The API renders the prompt once for that request and preserves the user and assistant message roles. If the stream reports `invalid-input`, check the argument keys and values against the prompt list.

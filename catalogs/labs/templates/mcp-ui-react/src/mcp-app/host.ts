import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
  type McpUiToolResultNotification,
} from "@modelcontextprotocol/ext-apps";
import {
  Array,
  Context,
  Effect,
  Layer,
  Option,
  Schema,
  SubscriptionRef,
} from "effect";

export class McpAppConnectionError extends Schema.TaggedError<
  McpAppConnectionError,
  { readonly brand: unique symbol }
>()("McpAppConnectionError", { cause: Schema.Defect() }) {}

export class McpToolCallError extends Schema.TaggedError<
  McpToolCallError,
  { readonly brand: unique symbol }
>()("McpToolCallError", { tool: Schema.String, cause: Schema.Defect() }) {}

/**
 * The tool call the host is showing this page for. Hosts may omit the tool
 * name, so a view can also recognise its call by decoding the result.
 */
export type ToolCall = {
  readonly name: Option.Option<string>;
  readonly result: Option.Option<unknown>;
};

const applyHostContext = (context: McpUiHostContext) => {
  if (context.theme !== undefined) applyDocumentTheme(context.theme);

  if (context.styles?.variables !== undefined) {
    applyHostStyleVariables(context.styles.variables);
  }

  if (context.styles?.css?.fonts !== undefined) {
    applyHostFonts(context.styles.css.fonts);
  }
};

const textContent = (result: McpUiToolResultNotification["params"]) =>
  Option.getOrUndefined(
    Array.findFirst(result.content, (part) => part.type === "text"),
  )?.text;

const successPayload = (result: McpUiToolResultNotification["params"]) =>
  result.structuredContent ?? textContent(result);

/** The schemas of an Effect `Tool`, as the page needs them to call it. */
export type AppTool<P, PI extends Readonly<Record<string, unknown>>, S, F> = {
  readonly name: string;
  readonly parametersSchema: Schema.Codec<P, PI>;
  readonly successSchema: Schema.Codec<S, unknown>;
  readonly failureSchema: Schema.Codec<F, unknown>;
};

export class McpAppHost extends Context.Service<
  McpAppHost,
  {
    readonly toolCall: SubscriptionRef.SubscriptionRef<Option.Option<ToolCall>>;
    readonly callTool: <P, PI extends Readonly<Record<string, unknown>>, S, F>(
      tool: AppTool<P, PI, S, F>,
      params: P,
    ) => Effect.Effect<S, F | McpToolCallError>;
  }
>()("McpAppHost") {
  static readonly layer = Layer.effect(
    McpAppHost,
    Effect.gen(function* () {
      const app = new App({ name: "Stack Effect app", version: "0.1.0" });
      const toolCall = yield* SubscriptionRef.make(Option.none<ToolCall>());
      const run = Effect.runForkWith(yield* Effect.context());

      const currentTool = () =>
        Option.fromNullishOr(app.getHostContext()?.toolInfo?.tool.name);

      const publish = (result: Option.Option<unknown>) =>
        run(
          SubscriptionRef.set(
            toolCall,
            Option.some({ name: currentTool(), result }),
          ),
        );

      // The host sends its first notifications as soon as the page connects,
      // so the handlers go in before `connect`.
      app.ontoolinput = () => publish(Option.none());
      app.ontoolresult = (result) => {
        if (result.isError !== true) {
          publish(Option.fromNullishOr(successPayload(result)));
        }
      };

      app.onhostcontextchanged = (changed) => applyHostContext(changed);

      yield* Effect.tryPromise({
        try: () => app.connect(),
        catch: (cause) => new McpAppConnectionError({ cause }),
      });
      yield* Effect.addFinalizer(() => Effect.promise(() => app.close()));

      const initial = app.getHostContext();

      if (initial !== undefined) applyHostContext(initial);

      // Keep a result that arrived during the handshake.
      if (Option.isSome(currentTool())) {
        yield* SubscriptionRef.update(
          toolCall,
          Option.orElse(() =>
            Option.some({ name: currentTool(), result: Option.none() }),
          ),
        );
      }

      const callTool = Effect.fn("McpAppHost.callTool")(function* <
        P,
        PI extends Readonly<Record<string, unknown>>,
        S,
        F,
      >(tool: AppTool<P, PI, S, F>, params: P) {
        const encoded = yield* Schema.encodeEffect(tool.parametersSchema)(
          params,
        ).pipe(
          Effect.mapError(
            (cause) => new McpToolCallError({ tool: tool.name, cause }),
          ),
        );

        const result = yield* Effect.tryPromise({
          try: () =>
            app.callServerTool({ name: tool.name, arguments: encoded }),
          catch: (cause) => new McpToolCallError({ tool: tool.name, cause }),
        });

        // Effect's McpServer sends a failure as the JSON text of its encoded value.
        if (result.isError === true) {
          const text = textContent(result) ?? "";

          const failure = yield* Schema.decodeEffect(
            Schema.fromJsonString(tool.failureSchema),
          )(text).pipe(
            Effect.mapError(
              () => new McpToolCallError({ tool: tool.name, cause: text }),
            ),
          );

          return yield* Effect.fail(failure);
        }

        return yield* Schema.decodeEffect(tool.successSchema)(
          successPayload(result),
        ).pipe(
          Effect.mapError(
            (cause) => new McpToolCallError({ tool: tool.name, cause }),
          ),
        );
      });

      return McpAppHost.of({ toolCall, callTool });
    }),
  );
}

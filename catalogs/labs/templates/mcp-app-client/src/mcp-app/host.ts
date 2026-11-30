import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
  type McpUiStyleVariableKey,
} from "@modelcontextprotocol/ext-apps";
import {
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

/** The tool call the host is showing this page for. */
export type ToolCall = {
  readonly name: string;
  readonly result: Option.Option<unknown>;
};

// Host tokens that stand in for the page's own theme tokens when the host sends them.
const HOST_TOKENS: Readonly<Record<string, McpUiStyleVariableKey>> = {
  "--background": "--color-background-primary",
  "--card": "--color-background-primary",
  "--popover": "--color-background-primary",
  "--muted": "--color-background-secondary",
  "--foreground": "--color-text-primary",
  "--card-foreground": "--color-text-primary",
  "--popover-foreground": "--color-text-primary",
  "--muted-foreground": "--color-text-secondary",
  "--border": "--color-border-primary",
  "--input": "--color-border-primary",
  "--ring": "--color-ring-primary",
  "--destructive": "--color-text-danger",
};

const applyHostContext = (context: McpUiHostContext) => {
  const root = document.documentElement;
  if (context.theme !== undefined) {
    applyDocumentTheme(context.theme);
    root.classList.toggle("dark", context.theme === "dark");
  }

  const variables = context.styles?.variables;
  if (variables !== undefined) {
    applyHostStyleVariables(variables);
    Object.entries(HOST_TOKENS)
      .filter(([, host]) => variables[host])
      .forEach(([token, host]) =>
        root.style.setProperty(token, `var(${host})`),
      );
  }
  if (context.styles?.css?.fonts !== undefined) {
    applyHostFonts(context.styles.css.fonts);
  }
};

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
      const run = Effect.runForkWith(yield* Effect.context<never>());

      const currentTool = () => app.getHostContext()?.toolInfo?.tool.name;

      // The host sends its first notifications as soon as the page connects,
      // so the handlers go in before `connect`.
      app.ontoolinput = () => {
        const name = currentTool();
        if (name !== undefined) {
          run(
            SubscriptionRef.set(
              toolCall,
              Option.some({ name, result: Option.none() }),
            ),
          );
        }
      };
      app.ontoolresult = (result) => {
        const name = currentTool();
        if (name !== undefined && result.isError !== true) {
          run(
            SubscriptionRef.set(
              toolCall,
              Option.some({
                name,
                result: Option.fromNullishOr(result.structuredContent),
              }),
            ),
          );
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
      const name = currentTool();
      if (name !== undefined) {
        yield* SubscriptionRef.set(
          toolCall,
          Option.some({ name, result: Option.none() }),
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
          const text =
            result.content.find((part) => part.type === "text")?.text ?? "";
          const failure = yield* Schema.decodeEffect(
            Schema.fromJsonString(tool.failureSchema),
          )(text).pipe(
            Effect.mapError(
              () => new McpToolCallError({ tool: tool.name, cause: text }),
            ),
          );
          return yield* Effect.fail(failure);
        }

        return yield* Schema.decodeUnknownEffect(tool.successSchema)(
          result.structuredContent,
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

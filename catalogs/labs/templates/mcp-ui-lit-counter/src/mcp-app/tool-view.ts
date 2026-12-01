import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ToolCall } from "./host";

/**
 * `Some` while the host shows this page for `tool`, holding the decoded result
 * of that call once the host sends it.
 */
export const toolView = <S, E>(
  call: AsyncResult.AsyncResult<Option.Option<ToolCall>, E>,
  tool: { readonly name: string; readonly successSchema: Schema.Codec<S, unknown> },
): Option.Option<Option.Option<S>> =>
  AsyncResult.value(call).pipe(
    Option.flatten,
    Option.flatMap(({ name, result }) => {
      const decoded = Option.flatMap(
        result,
        Schema.decodeUnknownOption(tool.successSchema),
      );
      // Without a tool name from the host, a result this tool can decode identifies the call.
      const matches = Option.match(name, {
        onSome: (name) => name === tool.name,
        onNone: () => Option.isSome(decoded),
      });
      return matches ? Option.some(decoded) : Option.none();
    }),
  );

import { useAtomValue } from "@effect/atom-react";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { toolCallAtom } from "../lib/atom";

/**
 * Renders its children while the host shows this page for `tool`, passing the
 * decoded result of that call once the host sends it.
 */
export const ToolView = <S,>({
  tool,
  children,
}: {
  tool: { readonly name: string; readonly successSchema: Schema.Codec<S, unknown> };
  children: (result: Option.Option<S>) => ReactNode;
}) => {
  const call = AsyncResult.value(useAtomValue(toolCallAtom)).pipe(
    Option.flatten,
  );

  if (Option.isNone(call)) return null;

  const result = Option.flatMap(
    call.value.result,
    Schema.decodeUnknownOption(tool.successSchema),
  );

  // Without a tool name from the host, a result this tool can decode identifies the call.
  const matches = Option.match(call.value.name, {
    onSome: (name) => name === tool.name,
    onNone: () => Option.isSome(result),
  });

  return matches ? children(result) : null;
};

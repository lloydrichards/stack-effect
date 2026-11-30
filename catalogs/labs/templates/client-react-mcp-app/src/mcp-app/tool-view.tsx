import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { toolCallAtom } from "./atoms";

/** Renders its children while the host shows this page for the named tool. */
export const ToolView = ({
  tool,
  children,
}: {
  tool: string;
  children: ReactNode;
}) => {
  const call = useAtomValue(toolCallAtom);
  const active = AsyncResult.value(call).pipe(
    Option.flatten,
    Option.exists((current) => current.name === tool),
  );
  return active ? children : null;
};

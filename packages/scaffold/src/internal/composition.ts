import type { ApplyError } from "@repo/domain/Apply";
import {
  CompositionOperation,
  type JsonCompositionOperation,
  type TypeScriptCompositionOperation,
} from "@repo/domain/Plan";
import { Effect } from "effect";
import { composeEnvExample } from "./envComposition";
import { composeJson } from "./jsonComposition";
import { composeIndex, composeMarkdown } from "./markdownComposition";
import { composeTypeScript } from "./typeScriptComposition";

const isJsonOp = (op: CompositionOperation): op is JsonCompositionOperation =>
  op.fileType === "json";

const isTypeScriptOp = (
  op: CompositionOperation,
): op is TypeScriptCompositionOperation => op.fileType === "typescript";

const isJsonFile = (path: string) => path.endsWith(".json");

const isTypeScriptFile = (path: string) =>
  path.endsWith(".ts") ||
  path.endsWith(".tsx") ||
  path.endsWith(".js") ||
  path.endsWith(".jsx");

/**
 * Applies planned composition operations to a file's contents.
 *
 * @internal
 */
export const compose: (
  path: string,
  contents: string,
  operations: ReadonlyArray<CompositionOperation>,
) => Effect.Effect<string, ApplyError> = Effect.fnUntraced(
  function* (path, contents, operations) {
    if (operations.length === 0) {
      return contents;
    }

    const env = operations.filter(
      CompositionOperation.isAnyOf(["env-example"]),
    );

    if (env.length > 0) return yield* composeEnvExample(path, contents, env);

    const index = operations.find(
      CompositionOperation.isAnyOf(["markdown-index"]),
    );

    if (index !== undefined) return yield* composeIndex(path, contents, index);

    const sections = operations.filter(
      CompositionOperation.isAnyOf(["markdown-section"]),
    );

    if (sections.length > 0)
      return yield* composeMarkdown(path, contents, sections);

    const jsonOps = operations.filter(isJsonOp);

    const jsonComposed =
      isJsonFile(path) && jsonOps.length > 0
        ? yield* composeJson(path, contents, jsonOps)
        : contents;

    const tsOps = operations.filter(isTypeScriptOp);

    return isTypeScriptFile(path) && tsOps.length > 0
      ? yield* composeTypeScript(path, jsonComposed, tsOps)
      : jsonComposed;
  },
);

import type { Apply } from "@repo/domain/Apply";
import type { RepositoryPath } from "@repo/domain/Plan";
import { Data, Effect, Option, Predicate } from "effect";
import { WriteRequest } from "./atomicWriter";
import * as Composition from "./composition";

/** @internal */
export type PreparedApplyAction = Data.TaggedEnum<{
  skip: { path: RepositoryPath };
  write: { request: WriteRequest };
}>;

/** @internal */
export const PreparedApplyAction = Data.taggedEnum<PreparedApplyAction>();

type ReadContents<E> = (
  path: RepositoryPath,
  preserveByteOrderMark?: boolean,
) => Effect.Effect<Option.Option<string>, E>;

const composeOutcome = Effect.fnUntraced(function* <E>(
  outcome: Extract<Apply["plan"]["outcomes"][number], { _tag: "composed" }>,
  mode: "create" | "modify" | "override",
  read: ReadContents<E>,
) {
  const preserveByteOrderMark = outcome.operations.some(
    (op) => op.fileType === "markdown" || op.fileType === "dotenv",
  );

  const existing =
    mode === "modify"
      ? yield* read(outcome.path, preserveByteOrderMark)
      : Option.none();

  const seed = Option.getOrUndefined(existing) ?? outcome.seedContents;

  const base =
    seed ??
    Option.getOrElse(yield* read(outcome.path), () =>
      outcome.path.endsWith(".json") ? "{}" : "",
    );

  const prefix =
    preserveByteOrderMark && base.startsWith("\uFEFF") ? "\uFEFF" : "";

  const text = yield* Composition.compose(
    outcome.path,
    base.slice(prefix.length),
    outcome.operations,
  );

  return prefix + text;
});

/** @internal */
export const resolveWrites = <E>(
  outcomes: Apply["plan"]["outcomes"],
  decisions: Apply["decisions"],
  { read }: { read: ReadContents<E> },
) => {
  const skipped = new Set(
    decisions.filter(({ value }) => value === "skip").map(({ path }) => path),
  );

  return Effect.forEach(
    outcomes,
    Effect.fnUntraced(function* (outcome) {
      const { path, classification } = outcome;

      if (classification === "unchanged" || skipped.has(path)) {
        return PreparedApplyAction.skip({ path });
      }

      const mode = classification === "conflict" ? "override" : classification;

      const contents = Predicate.isTagged(outcome, "complete")
        ? outcome.contents
        : yield* composeOutcome(outcome, mode, read);

      return PreparedApplyAction.write({
        request:
          mode === "create"
            ? WriteRequest.create({ path, contents })
            : WriteRequest.replace({ path, contents, reason: mode }),
      });
    }),
  );
};

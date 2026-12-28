import { Predicate } from "effect";
import { Ansi, Box } from "effect-boxes";
import { dual } from "effect/Function";

// ─── Panel ───────────────────────────────────────────────────────────────────

type BoxOperator<B> = <A>(box: Box.Box<A>) => Box.Box<A | B>;

type PanelOptions<B> = {
  readonly padding?: BoxOperator<B>;
  readonly border?: BoxOperator<B>;
  readonly margin?: BoxOperator<B>;
};

/**
 * Creates a bordered, padded section by composing Box operators in
 * CSS box-model order: content → padding → border → margin.
 *
 * Each layer accepts a Box operator. The result retains annotations from
 * the input box and includes any annotations the operators add.
 *
 * If no `border` operator is provided, defaults to `Box.border("rounded")`.
 *
 * @example
 * ```typescript
 * import { pipe } from "effect"
 * import { Ansi, Box } from "effect-boxes"
 * import { Panel } from "./Panel"
 *
 * // Data-first: pass box and options directly
 * const card = Panel.make(Box.text("Hello"), {
 *   padding: Box.pad(0, 1),
 *   border: Box.border("rounded"),
 * })
 *
 * // Data-last: use with pipe
 * const info = pipe(
 *   Box.text("Status: OK"),
 *   Panel.make({
 *     padding: Box.pad(1),
 *     border: Box.border("single", { annotation: Ansi.green }),
 *     margin: Box.pad(0, 1),
 *   })
 * )
 *
 * // Partial borders via Box.border options
 * const sidebar = pipe(
 *   Box.text("Menu"),
 *   Panel.make({
 *     padding: Box.pad(0, 1),
 *     border: Box.border("rounded", { sides: { right: false } }),
 *   })
 * )
 * ```
 */
export const Panel = {
  make: dual<
    {
      (options?: PanelOptions<never>): <A>(self: Box.Box<A>) => Box.Box<A>;
      (
        options: PanelOptions<Ansi.AnsiStyle>,
      ): <A>(self: Box.Box<A>) => Box.Box<A | Ansi.AnsiStyle>;
      <B>(options: PanelOptions<B>): <A>(self: Box.Box<A>) => Box.Box<A | B>;
    },
    <A, B = never>(
      self: Box.Box<A>,
      options?: PanelOptions<B>,
    ) => Box.Box<A | B>
  >(2, <A, B>(self: Box.Box<A>, options?: PanelOptions<B>): Box.Box<A | B> => {
    const ops = [
      options?.padding,
      options?.border ?? Box.border<never>("rounded"),
      options?.margin,
    ].filter(Predicate.isNotNullish);

    return ops.reduce<Box.Box<A | B>>((box, op) => op(box), self);
  }),
};

// ─── PromptChrome ────────────────────────────────────────────────────────────

/**
 * Shared prompt wrapper used by all interactive prompt components.
 * Applies a left-side thick border with inner left-padding, plus
 * consistent top/bottom margin (1 row each), matching the standard
 * prompt chrome pattern.
 *
 * @param annotation - Border colour, defaults to `Ansi.dim`
 *
 * @example
 * ```typescript
 * import { pipe } from "effect"
 * import { Ansi, Box } from "effect-boxes"
 * import { PromptChrome } from "./Panel"
 *
 * const wrapped = pipe(content, PromptChrome())
 * const errorWrapped = pipe(content, PromptChrome(Ansi.red))
 * ```
 */
export const PromptChrome = (annotation: Ansi.AnsiAnnotation = Ansi.dim) =>
  Panel.make({
    padding: Box.pad(0, 0, 0, 1),
    border: Box.border("thick", {
      annotation,
      sides: { top: false, bottom: false, right: false },
    }),
    margin: Box.pad(1, 0),
  });

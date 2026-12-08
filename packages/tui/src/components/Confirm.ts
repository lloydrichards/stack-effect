import { Data, Effect, Match, Option, Terminal } from "effect";
import { Ansi, Box, Cmd } from "effect-boxes";
import type { AnsiStyle } from "effect-boxes/Ansi";
import { Prompt } from "effect/cli";
import { KeyBinding, whenBinding } from "../lib/KeyBinding.js";
import * as Viewport from "../lib/Viewport.js";
import { Hint } from "./atom/Hint.js";
import { Panel, PromptChrome } from "./atom/Panel.js";

const Action = Data.taggedEnum<Prompt.ActionDefinition>();

export type ConfirmOptions = {
  /** An optional Box to render between the message and the buttons. */
  readonly children?: Box.Box<AnsiStyle>;
} & Prompt.ConfirmOptions;

type ConfirmState = {
  readonly cursor: number;
  readonly viewport: Viewport.State;
};

/** Rows reserved for prompt chrome (margin, message, gaps, buttons, hint). */
const CHROME_ROWS = 10;

/** Minimum rows for the children viewport. */
const MIN_VIEWPORT_ROWS = 3;

const ConfirmKeys = (hasChildren: boolean) => ({
  Scroll: new KeyBinding({
    keys: ["up", "down", "k", "j"],
    label: "↑/↓",
    action: "scroll",
    enabled: hasChildren,
  }),
  Toggle: new KeyBinding({
    keys: ["right", "left", "l", "h", "tab"],
    label: "←/→",
    action: "toggle",
  }),
  Submit: new KeyBinding({
    keys: ["enter", "return"],
    label: "enter",
    action: "next",
  }),
  Cancel: new KeyBinding({
    keys: ["escape"],
    label: "esc",
    action: "cancel",
  }),
});

export const Confirm = (options: ConfirmOptions): Prompt.Prompt<boolean> => {
  const message = options.message;
  const initialValue = options.initial ?? false;
  const confirmLabel = options.label?.confirm ?? "Yes";
  const denyLabel = options.label?.deny ?? "No";
  const childrenBox = options.children;

  const choices = [
    { title: confirmLabel, value: true },
    { title: denyLabel, value: false },
  ] as const;

  const hasChildren = childrenBox !== undefined && childrenBox.rows > 0;

  let cachedPreview:
    | { width: number; lines: ReadonlyArray<Box.Box<AnsiStyle>> }
    | undefined;

  // The platform terminal reports zero when stdout has no dimensions.
  const viewportHeight = (terminalRows: number) =>
    Math.max(MIN_VIEWPORT_ROWS, (terminalRows || 24) - CHROME_ROWS);

  const renderSubmitted = (value: boolean) =>
    Box.hsep(
      [
        Box.text("✔").pipe(Box.annotate(Ansi.green)),
        Box.text(message).pipe(Box.annotate(Ansi.bold)),
        Box.text(value ? confirmLabel : denyLabel),
      ],
      1,
      Box.top,
    );

  const renderButtons = (cursor: number) =>
    Box.hsep(
      choices.map((c, i) =>
        Box.text(`${i === cursor ? "⏵" : " "} ${c.title}`).pipe(
          Box.pad(0, 1),
          Box.annotate(i === cursor ? Ansi.bold : Ansi.fgDefault),
        ),
      ),
      1,
      Box.center1,
    );

  const childrenViewport = Effect.gen(function* () {
    const terminal = yield* Terminal.Terminal;
    const visibleHeight = viewportHeight(yield* terminal.rows);
    const width = Math.max(((yield* terminal.columns) || 80) - 10, 2);

    if (cachedPreview?.width !== width) {
      cachedPreview = {
        width,
        lines: childrenBox ? Viewport.linesFromBox(childrenBox, width) : [],
      };
    }

    return { ...cachedPreview, visibleHeight };
  });

  const renderChildrenViewport = Effect.fnUntraced(function* (
    viewport: Viewport.State,
  ) {
    const { lines, visibleHeight } = yield* childrenViewport;
    const { items } = Viewport.render(lines, viewport, visibleHeight);

    return Box.vcat(items, Box.left).pipe(
      Panel.make({ border: Box.border("rounded", { annotation: Ansi.dim }) }),
    );
  });

  const renderActive = Effect.fnUntraced(function* (state: ConfirmState) {
    const content = Box.vsep(
      [
        Box.text(message).pipe(Box.annotate(Ansi.bold)),
        ...(hasChildren ? [yield* renderChildrenViewport(state.viewport)] : []),
        renderButtons(state.cursor),
      ],
      1,
      Box.left,
    );

    return Box.vcat(
      [content.pipe(PromptChrome()), Hint(ConfirmKeys(hasChildren))],
      Box.left,
    );
  });

  const initialState: ConfirmState = {
    cursor: initialValue ? 0 : 1,
    viewport: Viewport.initial,
  };

  let hasRendered = false;

  return Prompt.Custom<ConfirmState, boolean>(initialState, {
    render: Effect.fnUntraced(function* (state, action) {
      const layout = yield* Action.$match(action, {
        Beep: () => renderActive(state),
        Submit: ({ value }) => Effect.succeed(renderSubmitted(value)),
        NextFrame: ({ state: s }) => renderActive(s),
      });

      // Compute previous frame height from old state; skip on initial render
      const clear = hasRendered
        ? Cmd.clearLines((yield* renderActive(state)).rows)
        : Cmd.cursorHide;

      hasRendered = true;

      const cmds = Action.$is("Submit")(action)
        ? Box.combine(Cmd.cursorShow, Cmd.cursorNextLine(1))
        : Cmd.cursorHide;

      return yield* Box.renderPretty(
        Box.combine(clear, layout.pipe(Box.combine(cmds))),
      );
    }),
    process: Effect.fnUntraced(function* (input, state) {
      const { lines, visibleHeight } = yield* childrenViewport;

      const bounds: Viewport.Bounds = {
        contentHeight: lines.length,
        visibleHeight,
      };

      const next = (patch: Partial<ConfirmState>) =>
        Action.NextFrame({ state: { ...state, ...patch } });

      return Match.value(input).pipe(
        whenBinding(ConfirmKeys(hasChildren).Scroll, (i) => {
          if (hasChildren) {
            const direction =
              i.key.name === "up" || i.key.name === "k" ? "up" : "down";

            const nextVp = Viewport.scroll(state.viewport, direction, bounds);

            if (Option.isSome(nextVp)) {
              return next({ viewport: nextVp.value });
            }
          }

          return next({});
        }),
        whenBinding(ConfirmKeys(hasChildren).Toggle, (i) => {
          const direction =
            i.key.name === "left" || i.key.name === "h" ? -1 : 1;

          return next({
            cursor:
              (state.cursor + direction + choices.length) % choices.length,
          });
        }),
        whenBinding(ConfirmKeys(hasChildren).Cancel, () =>
          Action.Submit({ value: false }),
        ),
        whenBinding(ConfirmKeys(hasChildren).Submit, () => {
          const selected = choices[state.cursor];

          if (selected) {
            return Action.Submit({ value: selected.value });
          }

          return Action.Beep();
        }),
        Match.orElse(() => next({})),
      );
    }),
    clear: Effect.fnUntraced(function* (_state) {
      return "";
    }),
  });
};

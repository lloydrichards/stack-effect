import { Array as Arr, Data, Effect, Match, Terminal } from "effect";
import { Ansi, Box, Cmd } from "effect-boxes";
import { Prompt } from "effect/cli";
import { KeyBinding, whenBinding } from "../lib/KeyBinding.js";
import { Hint } from "./atom/Hint.js";
import { Panel, PromptChrome } from "./atom/Panel.js";

const Action = Data.taggedEnum<Prompt.ActionDefinition>();

const HorizontalSelectKeys = {
  Right: new KeyBinding({
    keys: ["right", "l", "tab"],
    label: "←/→",
    action: "toggle",
  }),
  Left: new KeyBinding({
    keys: ["left", "h"],
    label: "←/→",
    action: "toggle",
    enabled: false,
  }),
  Submit: new KeyBinding({
    keys: ["enter", "return"],
    label: "enter",
    action: "select",
  }),
  Cancel: new KeyBinding({
    keys: ["escape"],
    label: "esc",
    action: "cancel",
  }),
};

/**
 * Groups items into rows that fit within the given width.
 * Similar to CSS flex-wrap behavior.
 */
const wrapItems = <A>(
  items: ReadonlyArray<Box.Box<A>>,
  maxWidth: number,
  gap: number,
): ReadonlyArray<ReadonlyArray<Box.Box<A>>> => {
  const rows: Array<Array<Box.Box<A>>> = [];
  let currentRow: Array<Box.Box<A>> = [];
  let currentWidth = 0;

  items.forEach((item) => {
    const itemWidth = item.cols;

    const widthWithGap =
      currentWidth > 0 ? currentWidth + gap + itemWidth : itemWidth;

    if (widthWithGap <= maxWidth || currentRow.length === 0) {
      currentRow.push(item);
      currentWidth = widthWithGap;

      return;
    }

    rows.push(currentRow);
    currentRow = [item];
    currentWidth = itemWidth;
  });

  if (currentRow.length > 0) rows.push(currentRow);

  return rows;
};

export const HorizontalSelect = <A extends string>(
  options: Prompt.SelectOptions<A>,
): Prompt.Prompt<A> => {
  const { message, choices } = options;

  const label = Box.text(message ?? "").pipe(Box.annotate(Ansi.bold));

  const renderSubmitted = (value: A) =>
    Box.hsep(
      [
        Box.text("✔").pipe(Box.annotate(Ansi.green)),
        label,
        Box.text(
          choices.find((choice) => choice.value === value)?.title ?? value,
        ),
      ],
      1,
      Box.top,
    );

  const renderActive = Effect.fnUntraced(function* (cursor: number) {
    const terminal = yield* Terminal.Terminal;
    const prefix = Box.text("?").pipe(Box.annotate(Ansi.cyan));

    const items = choices.map((c, i) => {
      const isSelected = i === cursor;

      return Box.text(`${isSelected ? "⏵" : " "} ${c.title}`).pipe(
        Panel.make({ padding: Box.pad(0, 1) }),
        Box.annotate(isSelected ? Ansi.bold : Ansi.fgDefault),
      );
    });

    const terminalWidth = (yield* terminal.columns) || 80;
    const gap = 2;
    const wrappedRows = wrapItems(items, terminalWidth - 4, gap); // -4 for chrome padding

    const itemsLayout = Box.vcat(
      Arr.map(wrappedRows, (row) => Box.hsep(row, gap, Box.center1)),
      Box.left,
    );

    const content = Box.vcat(
      [Box.hsep([prefix, label, Box.text(" ")], 2, Box.center1), itemsLayout],
      Box.left,
    );

    return Box.vcat(
      [content.pipe(PromptChrome()), Hint(HorizontalSelectKeys)],
      Box.left,
    );
  });

  let hasRendered = false;

  return Prompt.Custom<number, A>(0, {
    render: Effect.fnUntraced(function* (cursor, action) {
      const layout = yield* Action.$match(action, {
        Beep: () => renderActive(cursor),
        Submit: ({ value }) => Effect.succeed(renderSubmitted(value)),
        NextFrame: ({ state }) => renderActive(state),
      });

      // Compute previous frame height from old state; skip on initial render
      const clear = hasRendered
        ? Cmd.clearLines((yield* renderActive(cursor)).rows)
        : Cmd.cursorHide;

      hasRendered = true;

      const cmds = Action.$is("Submit")(action)
        ? Box.combine(Cmd.cursorShow, Cmd.cursorNextLine(1))
        : Cmd.cursorHide;

      return yield* Box.renderPretty(
        Box.combine(clear, layout.pipe(Box.combine(cmds))),
      );
    }),
    process: Effect.fnUntraced(function* (input, cursor) {
      return Match.value(input).pipe(
        whenBinding(HorizontalSelectKeys.Right, () =>
          Action.NextFrame({ state: (cursor + 1) % choices.length }),
        ),
        whenBinding(HorizontalSelectKeys.Left, () =>
          Action.NextFrame({
            state: (cursor - 1 + choices.length) % choices.length,
          }),
        ),
        whenBinding(HorizontalSelectKeys.Submit, () => {
          const selected = choices[cursor];

          if (selected) {
            return Action.Submit({ value: selected.value });
          }

          return Action.Beep();
        }),
        whenBinding(HorizontalSelectKeys.Cancel, () => {
          const [first] = choices;

          if (first) {
            return Action.Submit({ value: first.value });
          }

          return Action.Beep();
        }),
        Match.orElse(() => Action.NextFrame({ state: cursor })),
      );
    }),
    clear: Effect.fnUntraced(function* (_state) {
      return "";
    }),
  });
};

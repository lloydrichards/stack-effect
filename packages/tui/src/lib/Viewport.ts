/**
 * Viewport — a pure state machine for windowed content scrolling.
 *
 * Consumes ScrollAction and returns new state (for dedicated scroll keys).
 *
 * State is 2D (row + col) to support future horizontal scrolling,
 * but render currently only slices vertically.
 *
 * @module
 */
import { Option } from "effect";
import { Box } from "effect-boxes";
import type { AnsiStyle } from "effect-boxes/Ansi";

// ─── State ───────────────────────────────────────────────────────────────────

export type State = {
  readonly row: number;
  readonly col: number;
};

export const initial: State = { row: 0, col: 0 };

// ─── Actions ─────────────────────────────────────────────────────────────────

export type ScrollAction = "up" | "down" | "left" | "right";

// ─── Bounds ──────────────────────────────────────────────────────────────────

export type Bounds = {
  readonly contentHeight: number;
  readonly visibleHeight: number;
};

// ─── Metadata ────────────────────────────────────────────────────────────────

export type ViewportMeta = {
  readonly hasAbove: boolean;
  readonly hasBelow: boolean;
  readonly hasLeft: boolean;
  readonly hasRight: boolean;
  readonly offset: State;
  readonly contentHeight: number;
};

// ─── Active mode: consume scroll actions ─────────────────────────────────────

/**
 * Attempt to scroll in the given direction. Returns `Option.some(newState)` if
 * the action was consumed (offset changed), or `Option.none()` if the viewport
 * is already at its boundary.
 */
export const scroll = (
  state: State,
  action: ScrollAction,
  bounds: Bounds,
): Option.Option<State> => {
  const maxRow = Math.max(0, bounds.contentHeight - bounds.visibleHeight);

  switch (action) {
    case "up": {
      if (state.row <= 0) return Option.none();

      return Option.some({ ...state, row: state.row - 1 });
    }

    case "down": {
      if (state.row >= maxRow) return Option.none();

      return Option.some({ ...state, row: state.row + 1 });
    }

    case "left": {
      if (state.col <= 0) return Option.none();

      return Option.some({ ...state, col: state.col - 1 });
    }

    case "right": {
      // No horizontal bounds yet — allow unbounded right scroll
      return Option.some({ ...state, col: state.col + 1 });
    }
  }
};

// ─── Render ──────────────────────────────────────────────────────────────────

export type RenderResult = {
  readonly items: ReadonlyArray<Box.Box<AnsiStyle>>;
  readonly meta: ViewportMeta;
};

/**
 * Slice the items array through the viewport window, returning the visible
 * items and metadata about scroll position.
 */
export const render = (
  items: ReadonlyArray<Box.Box<AnsiStyle>>,
  state: State,
  visibleHeight: number,
): RenderResult => {
  const contentHeight = items.length;

  const clampedRow = Math.max(
    0,
    Math.min(state.row, Math.max(0, contentHeight - visibleHeight)),
  );

  return {
    items: items.slice(clampedRow, clampedRow + visibleHeight),
    meta: {
      hasAbove: clampedRow > 0,
      hasBelow: clampedRow + visibleHeight < contentHeight,
      hasLeft: state.col > 0,
      hasRight: false, // horizontal render not yet implemented
      offset: { row: clampedRow, col: state.col },
      contentHeight,
    },
  };
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const graphemes = new Intl.Segmenter();

/** Wrap rich content into viewport rows while retaining its annotations. */
export const linesFromBox = (
  box: Box.Box<AnsiStyle>,
  width: number,
): ReadonlyArray<Box.Box<AnsiStyle>> =>
  Box.renderPlainSync(box)
    .split("\n")
    .flatMap((text, index) => {
      const row = Box.cropHeight(box, index, 1);
      const lines: Array<Box.Box<AnsiStyle>> = [];
      let offset = 0;
      let columns = 0;

      for (const { segment } of graphemes.segment(text.trimEnd())) {
        const span = Box.cols(Box.char(segment));

        if (columns + span > width) {
          lines.push(Box.cropWidth(row, offset, columns));
          offset += columns;
          columns = 0;
        }

        columns += span;
      }

      return [...lines, Box.cropWidth(row, offset, columns)];
    });

import { describe, expect, it } from "@effect/vitest";
import { Box } from "effect-boxes";
import { ConflictDiff } from "../../src/components/ConflictDiff";

type Input = Parameters<typeof ConflictDiff>[0];

// Box pads every row to the block width.
const render = ({
  width = 80,
  ...input
}: Omit<Input, "width"> & { width?: number }) =>
  Box.renderPlainSync(ConflictDiff({ ...input, width }))
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trimEnd();

describe("ConflictDiff", () => {
  it("renders a unified diff of the override against the current file", () => {
    expect(
      render({
        path: "package.json",
        current: '{\n  "name": "app"\n}\n',
        overridden: '{\n  "name": "app",\n  "private": true\n}\n',
      }),
    ).toBe(
      [
        "--- package.json",
        "+++ package.json (override)",
        "@@ -1,3 +1,4 @@",
        " {",
        '-  "name": "app"',
        '+  "name": "app",',
        '+  "private": true',
        " }",
      ].join("\n"),
    );
  });

  it("numbers hunks from the first changed line of a longer file", () => {
    const current = Array.from({ length: 10 }, (_, i) => `line ${i + 1}\n`);
    const overridden = current.map((line, i) => (i === 7 ? "changed\n" : line));

    expect(
      render({
        path: "notes.txt",
        current: current.join(""),
        overridden: overridden.join(""),
      }),
    ).toContain("@@ -5,6 +5,6 @@");
  });

  it("shows every line as added when the path holds no file", () => {
    expect(
      render({ path: "a.ts", current: undefined, overridden: "x\ny\n" }),
    ).toBe(
      ["--- a.ts", "+++ a.ts (override)", "@@ -0,0 +1,2 @@", "+x", "+y"].join(
        "\n",
      ),
    );
  });

  it("says when an override would not change the file", () => {
    expect(render({ path: "a.ts", current: "x\n", overridden: "x\n" })).toBe(
      "Override leaves a.ts unchanged.",
    );
    expect(
      render({ path: "a.ts", current: "x\n", overridden: undefined }),
    ).toBe("Override leaves a.ts unchanged.");
  });

  it("wraps a long changed line so a change past the prompt width stays visible", () => {
    const prefix = "x".repeat(88);

    const rows = render({
      path: "long.ts",
      current: `${prefix}old-suffix\n`,
      overridden: `${prefix}new-suffix\n`,
      width: 70,
    }).split("\n");

    expect(rows).toEqual([
      "--- long.ts",
      "+++ long.ts (override)",
      "@@ -1,1 +1,1 @@",
      `-${"x".repeat(69)}`,
      `-${"x".repeat(19)}old-suffix`,
      `+${"x".repeat(69)}`,
      `+${"x".repeat(19)}new-suffix`,
    ]);
    expect(rows.every((row) => row.length <= 70)).toBe(true);
  });

  it("marks a line that loses or gains its final newline", () => {
    expect(
      render({ path: "a.ts", current: "x\ny\n", overridden: "x\ny" }),
    ).toBe(
      [
        "--- a.ts",
        "+++ a.ts (override)",
        "@@ -1,2 +1,2 @@",
        " x",
        "-y",
        "+y",
        "\\ No newline at end of file",
      ].join("\n"),
    );
  });

  it("wraps wide characters by terminal columns", () => {
    expect(
      render({
        path: "a.md",
        current: "本".repeat(18) + "before\n",
        overridden: "本".repeat(18) + "after\n",
        width: 32,
      }),
    ).toContain(`-${"本".repeat(15)}\n-${"本".repeat(3)}before`);
  });

  it("shows a carriage return that an override removes", () => {
    expect(render({ path: "a.ts", current: "x\r\n", overridden: "x\n" })).toBe(
      ["--- a.ts", "+++ a.ts (override)", "@@ -1,1 +1,1 @@", "-x␍", "+x"].join(
        "\n",
      ),
    );
  });

  it("shows changes to a byte order mark, tabs, and trailing spaces", () => {
    expect(
      render({
        path: "a.md",
        current: "\uFEFF\tTitle \n",
        overridden: "  Title\n",
      }),
    ).toContain("-⟨BOM⟩⇥Title␠\n+  Title");
  });
});

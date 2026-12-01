import { describe, expect, it } from "@effect/vitest";
import { Box } from "effect-boxes";
import { ConflictDiff } from "../../src/components/ConflictDiff";

// Box pads every row to the block width.
const render = (input: Parameters<typeof ConflictDiff>[0]) =>
  Box.renderPlainSync(ConflictDiff(input))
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
});

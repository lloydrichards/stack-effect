import { afterEach, describe, expect, it } from "@effect/vitest";
import { Box } from "effect-boxes";
import { NextStepsPreview } from "../../src/components/NextStepsPreview";

const originalColumns = Object.getOwnPropertyDescriptor(
  process.stdout,
  "columns",
);

const renderAt = (
  columns: number,
  input: Parameters<typeof NextStepsPreview>[0],
) => {
  Object.defineProperty(process.stdout, "columns", {
    value: columns,
    configurable: true,
  });

  return Box.renderPlainSync(NextStepsPreview(input));
};

const squeeze = (text: string) => text.replace(/[\s│]/g, "");

const input = {
  skippedScripts: [
    {
      label: "Migrate",
      command: "bun run --filter @repo/api db:migrate --name init",
    },
  ],
  steps: [
    "cd my-workspace",
    "Build the MCP UI with bun run --filter mcp-ui-dashboard build, then start the server with bun run dev",
    "curl -X POST http://localhost:3000/api/counter/increment -H 'content-type: application/json'",
  ],
};

describe("NextStepsPreview", () => {
  afterEach(() => {
    if (originalColumns === undefined) {
      Reflect.deleteProperty(process.stdout, "columns");
    } else {
      Object.defineProperty(process.stdout, "columns", originalColumns);
    }
  });

  it.each([76, 60, 40])(
    "wraps every step inside a %i column terminal",
    (columns) => {
      const output = renderAt(columns, input);
      const lines = output.split("\n");

      expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(
        columns,
      );
      expect(lines.some((line) => line.includes("╮"))).toBe(true);
      expect(lines.some((line) => line.includes("╯"))).toBe(true);

      const flattened = squeeze(output);

      for (const text of [
        ...input.steps,
        ...input.skippedScripts.map((script) => script.command),
        "Add modules with 'stack-effect add' or explore available options with 'stack-effect graph'",
      ]) {
        expect(flattened).toContain(squeeze(text));
      }
    },
  );

  it("breaks a single token longer than the terminal instead of clipping it", () => {
    const token = "x".repeat(120);
    const output = renderAt(60, { skippedScripts: [], steps: [token] });

    expect(
      Math.max(...output.split("\n").map((line) => line.length)),
    ).toBeLessThanOrEqual(60);
    expect(squeeze(output)).toContain(token);
  });

  it("preserves significant whitespace and explicit newlines", () => {
    const output = renderAt(76, {
      skippedScripts: [{ label: "Print", command: 'printf "a  b"' }],
      steps: ["cd my-workspace\nbun run dev"],
    });

    expect(output).toContain('printf "a  b"');
    expect(output).toMatch(/1\.\s+cd my-workspace/);
    expect(output).toMatch(/│\s+bun run dev\s+│/);
  });

  it("wraps double-width tokens by display width without clipping", () => {
    const token = "界".repeat(31);
    const output = renderAt(40, { skippedScripts: [], steps: [token] });
    const lines = output.split("\n");

    expect(
      Math.max(...lines.map((line) => Box.cols(Box.line(line)))),
    ).toBeLessThanOrEqual(40);
    expect(squeeze(output)).toContain(token);
  });

  it("wraps section headings to stay aligned at narrow terminal widths", () => {
    const output = renderAt(20, {
      skippedScripts: [{ label: "Init", command: "bun init" }],
      steps: ["bun dev"],
    });

    const lines = output.split("\n");

    expect(
      Math.max(...lines.map((line) => Box.cols(Box.line(line)))),
    ).toBeLessThanOrEqual(20);
    expect(lines.some((line) => line.includes("╮"))).toBe(true);
    expect(lines.some((line) => line.includes("╯"))).toBe(true);
    expect(squeeze(output)).toContain("SkippedScripts");
    expect(squeeze(output)).toContain("NextSteps");
  });

  it("renders nothing when there are no steps or skipped scripts", () => {
    expect(renderAt(60, { skippedScripts: [], steps: [] }).trim()).toBe("");
  });
});

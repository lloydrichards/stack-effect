import { describe, expect, it } from "@effect/vitest";
import { ApplyResult } from "@repo/domain/Apply";
import { RepositoryPath } from "@repo/domain/Plan";
import { Box } from "effect-boxes";
import { DryRunPreview } from "../../src/components/DryRunPreview";

const input = {
  blueprint: Box.text("blueprint"),
  plan: {
    summary: "summary",
    tree: Box.text("tree"),
    legend: Box.text("legend"),
  },
  changes: {
    apply: new ApplyResult({
      created: [RepositoryPath.make("apps/api.ts")],
      modified: [RepositoryPath.make("package.json")],
      skipped: [RepositoryPath.make("README.md")],
      failed: [],
    }),
  },
  finalize: { scripts: [] },
};

describe("DryRunPreview", () => {
  it("prints each cause under a failed write", () => {
    const output = Box.renderPlainSync(
      DryRunPreview({
        ...input,
        changes: {
          apply: new ApplyResult({
            created: [],
            modified: [],
            skipped: [],
            failed: [
              {
                path: RepositoryPath.make("apps/api.ts"),
                reason: "Could not rename apps/api.ts",
                causes: ["EACCES: permission denied"],
              },
            ],
          }),
        },
      }),
    );

    expect(output).toContain("Could not rename apps/api.ts");
    expect(output).toContain("Caused by: EACCES: permission denied");
  });

  it("keeps generated-file output absent unless requested", () => {
    const existingOutput = Box.renderPlainSync(DryRunPreview(input));

    const explicitUndefinedOutput = Box.renderPlainSync(
      DryRunPreview({
        ...input,
        changes: { ...input.changes, generatedFiles: undefined },
      }),
    );

    expect(explicitUndefinedOutput).toBe(existingOutput);
    expect(existingOutput).not.toContain("Generated Files");
  });

  it("labels known script phases and displays custom phase names", () => {
    const output = Box.renderPlainSync(
      DryRunPreview({
        ...input,
        finalize: {
          scripts: [
            { phase: "config", command: "bun install" },
            { phase: "post-finalize", command: "git init" },
            { phase: "custom-phase", command: "echo ready" },
          ],
        },
      }),
    );

    expect(output).toContain("Install & Format");
    expect(output).toContain("Post-Finalize");
    expect(output).toContain("custom-phase");
  });

  it("renders complete generated files in supplied path order", () => {
    const output = Box.renderPlainSync(
      DryRunPreview({
        ...input,
        changes: {
          ...input.changes,
          generatedFiles: [
            {
              path: "apps/api.ts",
              status: "created",
              contents: "export const first = 1;\nexport const second = 2;\n",
            },
            {
              path: "package.json",
              status: "modified",
              contents: '{\n  "name": "preview"\n}\n',
            },
          ],
        },
      }),
    );

    expect(output).toContain("Generated Files");
    expect(output).toContain("+ apps/api.ts");
    expect(output).toContain("~ package.json");
    expect(output).toContain("export const first = 1;");
    expect(output).toContain("export const second = 2;");
    expect(output).toContain('"name": "preview"');
    expect(output).not.toContain("README.md");
    expect(output.indexOf("apps/api.ts")).toBeLessThan(
      output.indexOf("package.json"),
    );
  });

  it("wraps long source lines to the supplied terminal width", () => {
    const longLine = "x".repeat(100);

    const output = Box.renderPlainSync(
      DryRunPreview({
        ...input,
        width: 60,
        changes: {
          ...input.changes,
          generatedFiles: [
            { path: "long.txt", status: "created", contents: longLine },
          ],
        },
      }),
    );

    expect(output.match(/x{2,}/g)).toEqual(["x".repeat(50), "x".repeat(50)]);
    expect(
      Math.max(...output.split("\n").map((line) => line.length)),
    ).toBeLessThanOrEqual(60);
  });
});

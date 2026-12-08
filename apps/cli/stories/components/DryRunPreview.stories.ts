import { ApplyResult } from "@repo/domain/Apply";
import preview from "../../.storybook/preview";
import { DryRunPreview } from "../../src/components/DryRunPreview";
import * as ScaffoldTree from "../../src/components/ScaffoldTree";
import {
  healthContents,
  healthPath,
  httpApiBlueprint,
  httpApiPlan,
  manifestPath,
} from "../fixtures/http-api";

const meta = preview.meta({
  args: { width: 80 },
  argTypes: { width: { control: { type: "number", min: 48, step: 1 } } },
});

const blueprint = ScaffoldTree.formatBlueprint(httpApiBlueprint).content;
const plan = ScaffoldTree.formatPlan(httpApiPlan);
const finalize = { scripts: [{ phase: "config", command: "bun install" }] };

const apply = new ApplyResult({
  created: [healthPath],
  modified: [manifestPath],
  skipped: [],
  failed: [],
});

export const Preview = meta.story({
  render: ({ width }) =>
    DryRunPreview({ blueprint, plan, changes: { apply }, finalize, width }),
});

export const WithGeneratedFiles = meta.story({
  render: ({ width }) =>
    DryRunPreview({
      blueprint,
      plan,
      changes: {
        apply,
        generatedFiles: [
          { path: healthPath, status: "created", contents: healthContents },
          {
            path: manifestPath,
            status: "modified",
            contents:
              '{\n  "name": "@repo/api",\n  "dependencies": { "effect": "4.2.0", "@repo/domain": "workspace:*" }\n}',
          },
        ],
      },
      finalize,
      width,
    }),
});

export const FailedWrite = meta.story({
  render: ({ width }) =>
    DryRunPreview({
      blueprint,
      plan,
      changes: {
        apply: new ApplyResult({
          created: [],
          modified: [manifestPath],
          skipped: [],
          failed: [
            {
              path: healthPath,
              reason: "Could not write the planned file",
              causes: ["EACCES: permission denied"],
            },
          ],
        }),
      },
      finalize,
      width,
    }),
});

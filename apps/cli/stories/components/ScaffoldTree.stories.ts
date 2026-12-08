import type { Plan } from "@repo/domain/Plan";
import { Ansi, Box } from "effect-boxes";
import preview from "../../.storybook/preview";
import * as ScaffoldTree from "../../src/components/ScaffoldTree";
import {
  dependencyConflictPlan,
  httpApiBlueprint,
  httpApiPlan,
} from "../fixtures/http-api";

const meta = preview.meta({});

const heading = (title: string) =>
  Box.text(title).pipe(Box.annotate(Ansi.combine(Ansi.bold, Ansi.cyan)));

const planBox = (plan: Plan) => {
  const formatted = ScaffoldTree.formatPlan(plan);

  return Box.vsep(
    [
      heading(formatted.title),
      Box.text(formatted.summary),
      formatted.tree,
      formatted.legend,
    ],
    1,
    Box.left,
  );
};

export const CrossTargetBlueprint = meta.story({
  render: () => {
    const { title, content } = ScaffoldTree.formatBlueprint(httpApiBlueprint);

    return Box.vsep([heading(title), content], 1, Box.left);
  },
});

export const PlannedFileChanges = meta.story({
  render: () => planBox(httpApiPlan),
});

export const DependencyConflict = meta.story({
  render: () => planBox(dependencyConflictPlan),
});

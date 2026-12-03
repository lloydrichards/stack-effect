import { assert, describe, it } from "@effect/vitest";
import { ModuleId, TargetKey } from "@repo/domain/Catalog";
import { RepositoryPath } from "@repo/domain/Plan";
import { RecipeTargetString } from "@repo/domain/Recipe";
import { Result, Schema } from "effect";
import * as LlmPlan from "../../src/lib/LlmPlan";

describe("LlmPlan.render", () => {
  it("renders a missing JSX slot with its path, slot id, and contributors", () => {
    const rendered = LlmPlan.render({
      outcomes: [],
      conflicts: [
        {
          _tag: "jsxSlotTargetNotFound",
          contributors: [
            { targetKey: TargetKey.make(".") },
            {
              targetKey: TargetKey.make("client-react/web"),
              moduleId: ModuleId.make("client-react-http-api"),
            },
          ],
          path: RepositoryPath.make("apps/web/src/App.tsx"),
          slotId: "components",
        },
      ],
      summary: {
        total: 1,
        create: 0,
        modify: 0,
        unchanged: 0,
        conflict: 1,
      },
      tree: "",
    });

    assert.deepStrictEqual(rendered.conflicts, [
      {
        path: "apps/web/src/App.tsx",
        kind: "jsx-slot-target-not-found",
        description:
          "Cannot find JSX slot `@slot:components` in apps/web/src/App.tsx; add the content manually",
        contributors: [
          "workspace/root",
          "client-react/web:client-react-http-api",
        ],
      },
    ]);
    // Contributor names are valid `--target` values, so a reader can pass them back to the CLI.
    const decode = Schema.decodeUnknownResult(RecipeTargetString);

    for (const name of rendered.conflicts.flatMap(
      ({ contributors }) => contributors,
    )) {
      assert.isTrue(Result.isSuccess(decode(name)), name);
    }
  });
});

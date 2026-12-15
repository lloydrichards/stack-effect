import { expect, test } from "@effect/vitest";
import { Blueprint } from "@repo/domain/Blueprint";
import { AsyncResult } from "effect/reactivity";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  RecipeBuilderPreviewContext,
  type RecipeBuilderPreviewModel,
} from "../../../app/components/recipe-builder/recipe-builder-context";
import { RepositoryExplorer } from "../../../app/components/recipe-builder/repository-explorer";
import { RecipeBuilderRpcError } from "../../../app/workers/recipe-builder/domain";

const explorer = (preview: RecipeBuilderPreviewModel) => (
  <RecipeBuilderPreviewContext value={preview}>
    <RepositoryExplorer />
  </RecipeBuilderPreviewContext>
);

test("distinguishes an incomplete selection, generation and failure before files arrive", async () => {
  const screen = await render(
    explorer({ canPreview: false, previewResult: AsyncResult.initial() }),
  );

  const status = page.getByRole("status");
  await expect
    .element(status)
    .toHaveTextContent(
      "Complete the Selection to generate the repository preview.",
    );
  await expect.element(status).toHaveAttribute("aria-busy", "false");

  await screen.rerender(
    explorer({ canPreview: true, previewResult: AsyncResult.initial(true) }),
  );
  await expect
    .element(status)
    .toHaveTextContent("Generating the repository preview…");
  await expect.element(status).toHaveAttribute("aria-busy", "true");

  await screen.rerender(
    explorer({
      canPreview: true,
      previewResult: AsyncResult.fail(
        new RecipeBuilderRpcError({ message: "Unable to generate files." }),
      ),
    }),
  );
  await expect.element(status).toHaveAttribute("aria-busy", "false");
  await expect
    .element(status)
    .toHaveTextContent(
      "The repository preview is unavailable. Check the project settings and try again.",
    );
  await expect
    .element(page.getByRole("button", { name: /Generated repository/ }))
    .toHaveTextContent("Generated repository");
});

test("reports zero files when the worker returns an empty preview", async () => {
  await render(
    explorer({
      canPreview: true,
      previewResult: AsyncResult.success({
        command: "bunx stack-effect create my-app",
        selection: { targets: [] },
        blueprint: new Blueprint({ nodes: [], edges: [] }),
        files: [],
      }),
    }),
  );
  await expect
    .element(
      page
        .getByRole("button", { name: /Generated repository/ })
        .getByText("0 files"),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("status"))
    .toHaveTextContent("The preview completed without generating any files.");
});

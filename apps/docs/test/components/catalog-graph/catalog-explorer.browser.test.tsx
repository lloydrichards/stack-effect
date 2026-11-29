import { expect, test } from "@effect/vitest";
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import CatalogExplorerRoute from "../../../app/routes/catalog-explorer";

test("restores a shared recipe after clearing the worker-laid-out graph", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/catalog-explorer?name=sample&target=cli%2Ftools%3Acli-command-hello",
      ]}
    >
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  const hello = page
    .getByRole("group", { name: "Catalog graph" })
    .getByRole("button", { name: "Hello Command", exact: true });
  await expect.element(hello).toHaveAttribute("aria-pressed", "true");

  const unrelated = page
    .getByRole("group", { name: "Catalog graph" })
    .getByRole("button", { name: "React Client", exact: true });
  await expect.element(unrelated).toHaveAttribute("data-muted", "true");

  const clear = page.getByRole("button", { name: "Clear all" }).element();
  if (!(clear instanceof HTMLButtonElement))
    throw new Error("Missing clear button");
  clear.focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(hello).toHaveAttribute("aria-pressed", "false");
  await expect.element(unrelated).toHaveAttribute("data-muted", "false");
  const reset = page.getByRole("button", { name: "Reset to recipe" });
  await expect.element(reset).toHaveFocus();
  await userEvent.keyboard("{Enter}");

  await expect.element(hello).toHaveAttribute("aria-pressed", "true");
  await expect
    .element(page.getByRole("link", { name: "Open in Builder" }))
    .toHaveAttribute(
      "href",
      "/builder?name=sample&target=cli%2Ftools%3Acli-command-hello",
    );
});

test("shows automatic module requirements for a selected target", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/catalog-explorer?name=sample&no-git=&target=cli%2Ftools",
      ]}
    >
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  const selection = page.getByRole("region", { name: "Selection" });
  await expect
    .element(selection.getByText("Hello Command", { exact: true }))
    .toBeVisible();
  await expect
    .element(
      selection.getByRole("img", {
        name: "Automatically included requirement",
      }),
    )
    .toBeVisible();
  await expect
    .element(
      page
        .getByRole("group", { name: "Catalog graph" })
        .getByRole("button", { name: "Hello Command", exact: true }),
    )
    .toHaveAttribute("aria-pressed", "false");
});

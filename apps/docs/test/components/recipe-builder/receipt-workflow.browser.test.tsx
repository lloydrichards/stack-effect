import { assert, expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import "../../../app/app.css";

test.each(["client-react", "client-foldkit"])(
  "chooses a database when selecting the %s receipt form",
  async (target) => {
    const labs = new URL("/registry/v1/labs.json", window.location.origin);

    const params = new URLSearchParams([
      ["name", "receipt-app"],
      ["catalog", "official"],
      ["catalog", `labs=${labs.href}`],
      ["target", `${target}/web`],
    ]);

    await render(
      <MemoryRouter initialEntries={[`/builder?${params}`]}>
        <RecipeBuilder />
      </MemoryRouter>,
    );

    const showTargets = () =>
      page.getByRole("button", { name: /Targets & files/u }).click();

    const client = page.getByRole("button", {
      name: `Configure modules for web, ${target}`,
    });

    await showTargets();
    await client.click();
    const form = page.getByRole("checkbox", { name: /Receipt Workflow Form/u });
    await expect.element(form).toBeEnabled();
    await page.getByText("Receipt Workflow Form", { exact: true }).click();

    const sqlite = page.getByRole("radio", {
      name: "SQLite Database",
      exact: true,
    });

    const postgres = page.getByRole("radio", {
      name: "Postgres Database",
      exact: true,
    });

    const copyCommand = page.getByRole("button", { name: "Copy command" });
    await sqlite.click();
    await expect.element(copyCommand).toBeEnabled();

    await page.getByText("Target settings", { exact: true }).click();
    await page
      .getByRole("button", { name: "Remove target db", exact: true })
      .click();
    await expect.element(postgres).toBeVisible();
    await expect.element(copyCommand).toBeDisabled();

    await postgres.click();
    await client.click();

    await expect.element(form).toBeChecked();
    await expect.element(copyCommand).toBeEnabled();
    const command = page.getByLabelText("Command to run locally");
    await expect
      .poll(() => command.element().textContent)
      .toContain("--target package-db/db:package-db-postgres");
    assert.notInclude(command.element().textContent, "package-db-sqlite");
  },
);

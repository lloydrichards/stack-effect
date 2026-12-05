import { expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import "../../../app/app.css";

test("shows the API target and dependencies required by Cluster Counter Form", async () => {
  const labs = new URL("/registry/v1/labs.json", window.location.origin);

  const params = new URLSearchParams([
    ["name", "counter-app"],
    ["catalog", "official"],
    ["catalog", `labs=${labs.href}`],
    ["target", "client-react/web:config-typescript-vite"],
  ]);

  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );

  await page.getByRole("button", { name: /Targets & files/u }).click();

  const web = page.getByRole("button", {
    name: "Configure modules for web, client-react",
  });

  const api = page.getByRole("button", {
    name: "Configure modules for api, server",
  });

  const counter = page.getByText("Cluster Counter Form", {
    exact: true,
  });

  await web.click();
  await expect.element(api).not.toBeInTheDocument();
  await counter.click();
  await expect.element(api).toBeVisible();
  await expect
    .element(api)
    .toHaveAccessibleDescription("apps/api Required by Cluster Counter Form");

  const dependencies = page.getByRole("list", {
    name: "Dependencies of Cluster Counter Form",
  });

  for (const title of [
    "Cluster Counter API",
    "HTTP API Endpoints",
    "HTTP API Contracts",
    "Cluster Counter Contracts",
  ]) {
    await expect
      .element(dependencies.getByText(title, { exact: true }))
      .toBeVisible();
  }

  await api.click();
  await expect
    .element(page.getByText("Cluster Counter API", { exact: true }))
    .toBeVisible();

  await expect
    .element(page.getByRole("checkbox", { name: /^Cluster Counter\b/u }))
    .not.toBeInTheDocument();

  await page.getByText("Effect DevTools", { exact: true }).click();
  await page.getByText("Target settings", { exact: true }).click();
  const targetName = page.getByLabelText("Target name");
  await targetName.fill("renamed-api");

  const renamedApi = page.getByRole("button", {
    name: "Configure modules for renamed-api, server",
  });

  await expect.element(api).toBeVisible();
  await expect.element(renamedApi).toHaveAttribute("aria-expanded", "true");
  await expect.element(api).toHaveAttribute("aria-expanded", "false");
  await api.click();
  await expect.element(api).toHaveAttribute("aria-expanded", "true");
  await expect.element(renamedApi).toHaveAttribute("aria-expanded", "false");
  await expect.element(targetName).not.toBeInTheDocument();

  await web.click();
  await counter.click();
  await expect.element(api).not.toBeInTheDocument();
  await expect.element(renamedApi).toBeVisible();
});

test("undoes removing Labs and restores its selected modules", async () => {
  const labs = new URL("/registry/v1/labs.json", window.location.origin);

  const params = new URLSearchParams([
    ["name", "labs-app"],
    ["catalog", "official"],
    ["catalog", `labs=${labs.href}`],
    ["target", "client-react/web:config-typescript-vite"],
  ]);

  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );

  const targetsStep = page.getByRole("button", { name: /Targets & files/u });

  const react = page.getByRole("button", {
    name: "Configure modules for web, client-react",
  });

  const counter = page.getByRole("checkbox", {
    name: /^Cluster Counter Form/u,
  });

  const receipt = page.getByRole("checkbox", {
    name: /^Receipt Workflow Form/u,
  });

  await targetsStep.click();
  await react.click();
  await page.getByText("Cluster Counter Form", { exact: true }).click();
  await page.getByText("Receipt Workflow Form", { exact: true }).click();
  await page
    .getByRole("radio", { name: "SQLite Database", exact: true })
    .click();

  if (react.element().getAttribute("aria-expanded") === "false")
    await react.click();
  await expect.element(counter).toBeChecked();
  await expect.element(receipt).toBeChecked();

  await page.getByRole("button", { name: "Edit setup" }).click();
  await page.getByRole("button", { name: /^Catalogs/u }).click();

  const removeLabs = page.getByRole("button", { name: "Remove catalog labs" });

  await removeLabs.click();
  await expect.element(removeLabs).not.toBeInTheDocument();
  await expect
    .element(
      page.getByText(
        /were removed:.*client-react-cluster-counter.*client-react-workflow-receipt/u,
      ),
    )
    .toBeVisible();

  await page
    .getByRole("textbox", { name: "Project name" })
    .fill("recovered-app");
  await page.getByRole("button", { name: "Undo removal" }).click();
  await expect.element(removeLabs).toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Project name" }))
    .toHaveValue("recovered-app");
  await expect
    .element(page.getByText(/could not be resolved in the current catalog/u))
    .not.toBeInTheDocument();

  await targetsStep.click();

  if (react.element().getAttribute("aria-expanded") === "false")
    await react.click();
  await expect.element(counter).toBeChecked();
  await expect.element(receipt).toBeChecked();

  const command = page.getByLabelText("Command to run locally");

  await expect
    .poll(() => command.element().textContent)
    .toContain("--target package-db/db:package-db-sqlite");
  await expect
    .poll(() => command.element().textContent)
    .toContain(`--catalog 'labs=${labs.href}'`);
});

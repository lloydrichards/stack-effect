import { expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";

test("opens CAFE targets without editing the recipe and follows a rename", async () => {
  await render(
    <MemoryRouter
      initialEntries={["/builder?name=cafe-app&target=cloudflare-worker/other"]}
    >
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await page.getByRole("button", { name: /Targets & files/u }).click();
  const preset = page.getByRole("checkbox", { name: "CAFE Starter" });
  const command = () =>
    page.getByRole("complementary", { name: "CLI command" }).element()
      .textContent ?? "";
  await preset.click();
  await expect.poll(command).toContain("workspace-alchemy-cafe");
  await page
    .getByRole("button", {
      name: "Configure modules for api, cloudflare-worker",
    })
    .click();
  await page.getByText("Target settings", { exact: true }).click();
  const name = page.getByLabelText("Target name");
  await expect.element(name).toHaveValue("api");
  expect(command()).not.toContain("cafe-app-binding");

  await name.fill("Invalid Name");
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("backend");
  await expect
    .poll(command)
    .toContain("--target cloudflare-worker/backend:cafe-app-binding");
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for api, cloudflare-worker",
      }),
    )
    .not.toBeInTheDocument();

  await preset.click();
  await expect.poll(command).not.toContain("workspace-alchemy-cafe");
  await expect.poll(command).toContain("--target cloudflare-worker/other");
  expect(command()).not.toContain("--target cloudflare-worker/backend");
  expect(command()).not.toContain("cafe-app-binding");
});

test("can rename the CAFE Worker when another app occupies apps/api", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/builder?name=cafe-app&target=server/api&target=workspace/cafe-app:workspace-alchemy-cafe",
      ]}
    >
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await expect
    .element(page.getByText(/ambiguous owners.*apps\/api/u))
    .toBeVisible();
  await page.getByRole("button", { name: /Targets & files/u }).click();
  await page
    .getByRole("button", {
      name: "Configure modules for api, cloudflare-worker",
    })
    .click();
  await page.getByText("Target settings", { exact: true }).click();
  await page.getByLabelText("Target name").fill("backend");

  const command = () =>
    page.getByRole("complementary", { name: "CLI command" }).element()
      .textContent ?? "";
  await expect
    .poll(command, { timeout: 10_000 })
    .toContain("--target cloudflare-worker/backend:cafe-app-binding");
  expect(command()).toContain("--target server/api");
});

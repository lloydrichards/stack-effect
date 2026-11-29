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
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for domain, package",
      }),
    )
    .toHaveAccessibleDescription("packages/domain Included by CAFE Starter");
  await page.getByRole("button", { name: "Add another target" }).click();
  await expect
    .element(page.getByRole("radio", { name: /Foldkit Client/u }))
    .toBeVisible();
  await expect
    .element(page.getByRole("radio", { name: /Shared Package/u }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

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

test("keeps Cluster Counter selected while the CAFE Worker path is corrected", async () => {
  const labs = new URL("/registry/v1/labs.json", window.location.origin);
  const params = new URLSearchParams([
    ["name", "cafe-app"],
    ["catalog", "official"],
    ["catalog", `labs=${labs.href}`],
    ["target", "workspace/cafe-app:workspace-alchemy-cafe"],
  ]);
  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await expect
    .element(page.getByRole("button", { name: /Targets & files/u }))
    .toHaveAttribute("aria-current", "step");
  const web = page.getByRole("button", {
    name: "Configure modules for web, client-foldkit",
  });
  await web.click();

  const chat = page.getByRole("checkbox", { name: /^AI Chat/u });
  const counter = page.getByRole("checkbox", {
    name: /^Cluster Counter Form/u,
  });
  await expect.element(chat).toBeEnabled();
  await expect.element(counter).toBeEnabled();
  await page.getByText("Cluster Counter Form", { exact: true }).click();
  await expect.element(counter).toBeChecked();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for api, cloudflare-worker",
      }),
    )
    .toHaveAccessibleDescription(/Rename the CAFE Worker.*apps\/api/u);

  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toHaveAccessibleDescription("apps/api Required by Cluster Counter Form");

  await page
    .getByRole("button", {
      name: "Use apps/cloudflare-worker-api for the CAFE Worker",
    })
    .click();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for api, cloudflare-worker",
      }),
    )
    .toHaveAccessibleDescription(
      "apps/cloudflare-worker-api Included by CAFE Starter",
    );
  const explorer = page.getByRole("link", { name: "View in Explorer" });
  await expect
    .poll(() =>
      new URL(
        explorer.element().getAttribute("href") ?? "",
        location.origin,
      ).searchParams.get("cafe-target"),
    )
    .toBe("cloudflare-worker/");

  await expect.element(counter).toBeChecked();
  await expect
    .element(
      page.getByRole("button", { name: "Configure modules for api, server" }),
    )
    .toBeVisible();
  await expect.element(chat).toBeEnabled();
});

test("keeps the CAFE Worker path when Cluster Counter reuses the Presence server", async () => {
  const labs = new URL("/registry/v1/labs.json", window.location.origin);
  const params = new URLSearchParams([
    ["name", "cafe-app"],
    ["catalog", "official"],
    ["catalog", `labs=${labs.href}`],
    ["target", "workspace/cafe-app:workspace-alchemy-cafe"],
  ]);
  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await page
    .getByRole("button", { name: "Configure modules for web, client-foldkit" })
    .click();
  await page.getByText("WebSocket Presence", { exact: true }).click();
  const server = page.getByRole("button", {
    name: "Configure modules for api, server",
  });
  await expect.element(server).toHaveAccessibleDescription(/apps\/server-api/u);

  await page.getByText("Cluster Counter Form", { exact: true }).click();
  await expect
    .element(page.getByRole("checkbox", { name: /^Cluster Counter Form/u }))
    .toBeChecked();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for api, cloudflare-worker",
      }),
    )
    .toHaveAccessibleDescription("apps/api Included by CAFE Starter");
  await expect
    .element(page.getByRole("button", { name: "Rename CAFE Worker" }))
    .not.toBeInTheDocument();
  await expect
    .poll(
      () =>
        page.getByRole("complementary", { name: "CLI command" }).element()
          .textContent ?? "",
    )
    .toMatch(
      /client-foldkit-cluster-counter.*--target server\/:server-ws-presence/u,
    );
});

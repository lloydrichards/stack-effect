import { expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import "../../../app/app.css";

const openBuilder = async (query = "") => {
  await render(
    <MemoryRouter initialEntries={[`/builder${query}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );

  await page.getByRole("button", { name: /Targets & files/u }).click();
};

const databaseModules = page.getByRole("button", {
  name: "Configure modules for db, package-db",
});

const providerChoices = page.getByRole("group", {
  name: "Db sql",
  exact: true,
});

const copyCommand = page.getByRole("button", { name: "Copy command" });

const command = () =>
  page.getByLabelText("Command to run locally").element().textContent;

test.each([
  { name: "", path: "packages/db", label: "db" },
  {
    name: "team/reporting",
    path: "packages/team/reporting",
    label: "team/reporting",
  },
])(
  "adds Database Package at $path and switches providers",
  async ({ name, path, label }) => {
    await openBuilder();
    const picker = page.getByRole("list", { name: "Target types" });

    await picker.getByText("Database Package", { exact: true }).click();
    const review = page.getByRole("form", { name: "Database Package" });
    await expect
      .element(
        review.getByText(
          "Shared database providers, migrations, and repositories",
        ),
      )
      .toBeVisible();
    await review.getByLabelText("Target name (optional)").fill(name);
    await expect.element(review.getByText(path, { exact: true })).toBeVisible();
    await review.getByRole("button", { name: "Add Database Package" }).click();

    const modules = page.getByRole("button", {
      name: `Configure modules for ${label}, package-db`,
    });

    await modules.click();
    const sqlite = page.getByRole("radio", { name: "SQLite Database" });
    const postgres = page.getByRole("radio", { name: "Postgres Database" });
    await expect
      .element(
        providerChoices.getByRole("radio", { name: "None", exact: true }),
      )
      .toBeChecked();
    await expect.element(copyCommand).toBeEnabled();

    await sqlite.click();
    await expect.element(sqlite).toBeChecked();
    await expect
      .poll(command)
      .toContain(`package-db/${name}:package-db-sqlite`);
    await postgres.click();
    await expect.element(postgres).toBeChecked();
    await expect
      .poll(command)
      .toContain(`package-db/${name}:package-db-postgres`);
    await expect.poll(command).not.toContain("package-db-sqlite");

    await page.getByText("Target settings", { exact: true }).click();
    await page
      .getByRole("button", { name: `Remove target ${label}`, exact: true })
      .click();
    await expect.element(modules).not.toBeInTheDocument();
  },
);

test("restores an existing Todo recipe and uses ordinary provider choices", async () => {
  const params = new URLSearchParams({ name: "todo" });
  params.append(
    "target",
    "client-react/team/customer-operations/web:config-typescript-vite,client-react-http-api-todos",
  );
  params.append("target", "server/api:server-http-api-todos");
  params.append("target", "package-db/db:package-db-sqlite");
  await openBuilder(`?${params}`);

  const react = page.getByRole("button", {
    name: "Configure modules for team/customer-operations/web, client-react",
  });

  await expect
    .element(react)
    .toHaveAccessibleDescription("apps/team/customer-operations/web");
  await react.click();

  const worker = page.getByRole("radio", {
    name: "HTTP API Client (Cloudflare Worker)",
  });

  await expect.element(worker).toBeDisabled();
  await expect
    .element(worker)
    .toHaveAccessibleDescription("Conflicts with Todo List.");
  await expect
    .element(page.getByText("Conflicts with Todo List.", { exact: true }))
    .toBeVisible();

  await databaseModules.click();
  const sqlite = page.getByRole("radio", { name: "SQLite Database" });
  const postgres = page.getByRole("radio", { name: "Postgres Database" });
  await expect.element(sqlite).toBeChecked();
  await expect
    .element(providerChoices.getByRole("radio", { name: "None", exact: true }))
    .not.toBeInTheDocument();

  await postgres.click();
  await expect.element(postgres).toBeChecked();
  await expect.poll(command).toContain("package-db/db:package-db-postgres");
  await expect.poll(command).toContain("client-react-http-api-todos");
  await expect.poll(command).not.toContain("package-db-sqlite");

  await page.getByText("Target settings", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Target name", exact: true })
    .fill("team/tasks");
  await userEvent.keyboard("{Tab}");

  await expect.element(copyCommand).toBeEnabled();
  await expect.element(databaseModules).not.toBeInTheDocument();
  await expect
    .poll(command)
    .toContain("package-db/team/tasks:package-db-postgres");
  await expect
    .poll(command)
    .toContain(
      '"role":"database","target":{"kind":"package-db","name":"team/tasks"}',
    );
});

test("asks for a provider when Todo List needs a database", async () => {
  await openBuilder("?name=todo&target=client-react/web");

  const react = page.getByRole("button", {
    name: "Configure modules for web, client-react",
  });

  await react.click();
  await page.getByText("Todo List", { exact: true }).click();

  const sqlite = page.getByRole("radio", { name: "SQLite Database" });
  await expect.element(sqlite).toBeVisible();
  await expect.element(copyCommand).toBeDisabled();

  await react.click();
  await expect
    .element(page.getByRole("checkbox", { name: /^Todo List/u }))
    .toBeChecked();
  await page.getByText("Todo List", { exact: true }).click();
  await expect.element(databaseModules).not.toBeInTheDocument();
  await expect.element(copyCommand).toBeEnabled();
});

test("offers a provider on the database bound by a shared Todo recipe", async () => {
  const params = new URLSearchParams({ name: "named-todos" });
  params.append(
    "target",
    "client-react/web:config-typescript-vite,client-react-http-api-todos",
  );
  params.append("target", "server/api:server-http-api-todos");
  params.append(
    "bind-target",
    JSON.stringify({
      owner: { kind: "server", name: "api" },
      moduleId: "server-todo-persistence",
      role: "database",
      target: { kind: "package-db", name: "team/tasks" },
    }),
  );
  await openBuilder(`?${params}`);

  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for team/tasks, package-db",
      }),
    )
    .toBeVisible();
  await expect.element(databaseModules).not.toBeInTheDocument();
  await page.getByRole("radio", { name: "SQLite Database" }).click();

  await expect.element(copyCommand).toBeEnabled();
  await expect
    .poll(command)
    .toContain("package-db/team/tasks:package-db-sqlite");
  await expect.poll(command).toContain('"role":"database"');

  await page.getByText("Target settings", { exact: true }).click();
  const name = page.getByRole("textbox", { name: "Target name", exact: true });
  await name.fill("team/work-items");
  await userEvent.keyboard("{Tab}");

  await expect.element(copyCommand).toBeEnabled();
  await expect
    .poll(command)
    .toContain("package-db/team/work-items:package-db-sqlite");
  await expect
    .poll(command)
    .toContain(
      '"role":"database","target":{"kind":"package-db","name":"team/work-items"}',
    );
});

test("keeps the named database binding until the last Todo endpoint is removed", async () => {
  const params = new URLSearchParams({ name: "named-todos" });
  params.append(
    "target",
    "server/api:server-http-api-todos,server-http-rpc-todos",
  );
  params.append("target", "package-db/team/tasks:package-db-sqlite");
  params.append(
    "bind-target",
    JSON.stringify({
      owner: { kind: "server", name: "api" },
      moduleId: "server-todo-persistence",
      role: "database",
      target: { kind: "package-db", name: "team/tasks" },
    }),
  );
  await openBuilder(`?${params}`);

  await page
    .getByRole("button", { name: "Configure modules for api, server" })
    .click();
  await expect.element(copyCommand).toBeEnabled();
  await page.getByText("Todo Endpoints (HTTP API)", { exact: true }).click();
  await expect.poll(command).not.toContain("server-http-api-todos");
  await expect.poll(command).toContain('"role":"database"');
  await expect.element(copyCommand).toBeEnabled();

  await page.getByText("Todo Operations (HTTP RPC)", { exact: true }).click();
  await expect.poll(command).not.toContain("server-http-rpc-todos");
  await expect.poll(command).not.toContain("server-todo-persistence");
  await expect
    .poll(command)
    .toContain("package-db/team/tasks:package-db-sqlite");
  await expect.element(copyCommand).toBeEnabled();
});

test("checks the Database Package destination before adding it", async () => {
  await openBuilder("?name=example&target=package-ai/db");
  await page.getByRole("button", { name: "Add another target" }).click();
  await page
    .getByRole("list", { name: "Target types" })
    .getByText("Database Package", { exact: true })
    .click();

  const review = page.getByRole("form", { name: "Database Package" });
  await review.getByLabelText("Target name (optional)").fill("db");

  await expect
    .element(
      review.getByText("This name conflicts with the target at packages/db."),
    )
    .toBeVisible();
  await expect
    .element(review.getByRole("button", { name: "Add Database Package" }))
    .toBeDisabled();
});

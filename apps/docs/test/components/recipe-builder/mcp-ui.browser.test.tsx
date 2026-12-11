import { assert, expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import "../../../app/app.css";

const renderBuilder = async (
  targets: Array<string>,
  bindings: Array<string> = [],
) => {
  const labs = new URL("/registry/v1/labs.json", window.location.origin);

  const params = new URLSearchParams([
    ["name", "mcp-workspace"],
    ["catalog", "official"],
    ["catalog", `labs=${labs.href}`],
    ...targets.map((target) => ["target", target]),
    ...bindings.map((binding) => ["bind-target", binding]),
  ]);

  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await page.getByRole("button", { name: /Targets & files/u }).click();
};

test("waits for React and removes the server included by the UI", async () => {
  await renderBuilder(["client-react/web"]);
  await page.getByRole("button", { name: "Add another target" }).click();
  await page
    .getByRole("list", { name: "Target types" })
    .getByRole("button", { name: /^MCP UI/u })
    .click();
  await page.getByRole("button", { name: "Add MCP UI", exact: true }).click();

  const copy = page.getByRole("button", { name: "Copy command" });
  const react = page.getByRole("radio", { name: "React", exact: true });

  const server = page.getByRole("button", {
    name: "Configure modules for server-mcp, server-mcp",
  });

  await expect.element(react).not.toBeChecked();
  await expect.element(server).not.toBeInTheDocument();
  await expect.element(copy).toBeDisabled();

  await react.click();
  await expect.element(server).toBeVisible();
  await expect.element(copy).toBeEnabled();
  await expect.element(react).toBeChecked();

  const counter = page.getByRole("checkbox", {
    name: /^Cluster Counter Form\b/u,
  });

  await expect.element(counter).not.toBeChecked();
  await page.getByText("Cluster Counter Form (React)", { exact: true }).click();
  await expect.element(counter).toBeChecked();
  await server.click();
  await expect
    .element(page.getByText("MCP Apps Extension", { exact: true }))
    .toBeVisible();

  const mcpUi = page.getByRole("button", {
    name: "Configure modules for mcp-ui (React), mcp-ui",
  });

  if (mcpUi.element().getAttribute("aria-expanded") === "false")
    await mcpUi.click();
  await page.getByText("Target settings", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove target mcp-ui", exact: true })
    .click();
  await expect.element(server).not.toBeInTheDocument();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for web, client-react",
      }),
    )
    .toBeVisible();
});

test("connects to the selected existing MCP server", async () => {
  await renderBuilder([
    "mcp-ui/:mcp-ui-react",
    "server-mcp/tools",
    "server-mcp/other",
  ]);
  await page
    .getByRole("button", {
      name: "Configure modules for mcp-ui (React), mcp-ui",
    })
    .click();
  const copy = page.getByRole("button", { name: "Copy command" });
  await expect.element(copy).toBeDisabled();
  await page.getByRole("radio", { name: "tools", exact: true }).click();
  await page.getByText("Cluster Counter Form (React)", { exact: true }).click();
  await expect.element(copy).toBeEnabled();
  assert.include(
    page.getByLabelText("Command to run locally").element().textContent,
    "server-mcp/tools",
  );
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp, server-mcp",
      }),
    )
    .not.toBeInTheDocument();

  const mcpUi = page.getByRole("button", {
    name: "Configure modules for mcp-ui (React), mcp-ui",
  });

  if (mcpUi.element().getAttribute("aria-expanded") === "false")
    await mcpUi.click();
  await page.getByText("Target settings", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove target mcp-ui", exact: true })
    .click();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for tools, server-mcp",
      }),
    )
    .toBeVisible();
});

test("serves every UI from one automatically added server", async () => {
  await renderBuilder([
    "mcp-ui/dashboard:mcp-ui-react",
    "mcp-ui/reports:mcp-ui-lit",
  ]);
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp, server-mcp",
      }),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp-2, server-mcp",
      }),
    )
    .not.toBeInTheDocument();
});

test("adds a second server when two UIs each choose Counter", async () => {
  await renderBuilder([
    "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
    "mcp-ui/reports:mcp-ui-react",
  ]);
  const copy = page.getByRole("button", { name: "Copy command" });
  await expect.element(copy).toBeEnabled();
  await page
    .getByRole("button", {
      name: "Configure modules for reports (React), mcp-ui",
    })
    .click();
  await page.getByText("Cluster Counter Form (React)", { exact: true }).click();
  await expect.element(copy).toBeEnabled();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp-2, server-mcp",
      }),
    )
    .toBeVisible();
  assert.include(
    page.getByLabelText("Command to run locally").element().textContent,
    '"role":"server","target":{"kind":"server-mcp","name":"server-mcp-2"}',
  );
});

test("gives the second Counter UI its own server after adding both UIs", async () => {
  await renderBuilder(["client-react/web"]);
  const copy = page.getByRole("button", { name: "Copy command" });

  for (let added = 0; added < 2; added++) {
    await page.getByRole("button", { name: "Add another target" }).click();
    await page
      .getByRole("list", { name: "Target types" })
      .getByRole("button", { name: /^MCP UI/u })
      .click();
    await page.getByRole("button", { name: "Add MCP UI", exact: true }).click();
    await page.getByRole("radio", { name: "React", exact: true }).click();
    await expect.element(copy).toBeEnabled();
  }

  const uis = page.getByRole("button", {
    name: /^Configure modules for .+ \(React\), mcp-ui$/u,
  });

  for (const ui of uis.elements()) {
    if (ui.getAttribute("aria-expanded") === "false") await userEvent.click(ui);
    await page
      .getByText("Cluster Counter Form (React)", { exact: true })
      .click();
    await expect.element(copy).toBeEnabled();
  }

  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp-2, server-mcp",
      }),
    )
    .toBeVisible();
});

test("honors a shared server-to-UI binding when multiple servers exist", async () => {
  await renderBuilder(
    [
      "mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter",
      "server-mcp/tools",
      "server-mcp/other",
    ],
    [
      JSON.stringify({
        owner: { kind: "server-mcp", name: "tools" },
        moduleId: "server-mcp-app-view",
        role: "view",
        target: { kind: "mcp-ui", name: "dashboard" },
      }),
    ],
  );
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();

  const command = () =>
    page.getByLabelText("Command to run locally").element().textContent;

  assert.include(
    command(),
    '"role":"server","target":{"kind":"server-mcp","name":"tools"}',
  );
  // The server takes every connected UI, so the older UI binding is not replayed.
  assert.notInclude(command(), '"role":"view"');

  assert.notInclude(command(), '"moduleId":"mcp-ui-react-counter"');
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for server-mcp, server-mcp",
      }),
    )
    .not.toBeInTheDocument();

  await page
    .getByRole("button", {
      name: "Configure modules for tools, server-mcp",
    })
    .click();
  await page.getByText("Target settings", { exact: true }).click();
  const targetName = page.getByRole("textbox", { name: "Target name" });
  await targetName.fill("renamed-tools");
  await userEvent.keyboard("{Tab}");
  await expect
    .element(page.getByRole("button", { name: "Copy command" }))
    .toBeEnabled();
  await expect
    .poll(command)
    .toContain(
      '"role":"server","target":{"kind":"server-mcp","name":"renamed-tools"}',
    );
});

test("preserves the server connection when Counter is removed", async () => {
  await renderBuilder(
    ["mcp-ui/dashboard:mcp-ui-react,mcp-ui-react-counter", "server-mcp/tools"],
    [
      JSON.stringify({
        owner: { kind: "mcp-ui", name: "dashboard" },
        moduleId: "mcp-ui-connect",
        role: "server",
        target: { kind: "server-mcp", name: "tools" },
      }),
    ],
  );
  const copy = page.getByRole("button", { name: "Copy command" });
  await expect.element(copy).toBeEnabled();
  await page
    .getByRole("button", {
      name: "Configure modules for dashboard (React), mcp-ui",
    })
    .click();
  await page.getByText("Cluster Counter Form (React)", { exact: true }).click();
  await expect.element(copy).toBeEnabled();

  const command = () =>
    page.getByLabelText("Command to run locally").element().textContent;

  await expect.poll(command).not.toContain("mcp-ui-react-counter");
  await expect.poll(command).toContain("server-mcp/tools");
});

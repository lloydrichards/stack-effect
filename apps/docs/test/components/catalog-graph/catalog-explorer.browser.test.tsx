import { expect, test } from "@effect/vitest";
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import CatalogExplorerRoute from "../../../app/routes/catalog-explorer";

test("restores a shared recipe after clearing the worker-laid-out graph", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/explorer?name=sample&target=cli%2Ftools%3Acli-command-hello",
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
    .element(page.getByRole("link", { name: "Back to Builder" }))
    .toHaveAttribute(
      "href",
      "/builder?name=sample&target=cli%2Ftools%3Acli-command-hello",
    );
});

test("shows automatic module requirements for a selected target", async () => {
  await render(
    <MemoryRouter
      initialEntries={["/explorer?name=sample&no-git=&target=cli%2Ftools"]}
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

const toggleCatalog = (name: string) => {
  const label = [...document.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.trim() === name,
  );

  if (!label) throw new Error(`Missing catalog label: ${name}`);
  label.click();
};

test("keeps departing route styling while removing all catalogs", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/explorer?name=sample&target=cli%2Ftools%3Acli-command-hello",
      ]}
    >
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  const react = page.getByRole("button", { name: "React Client", exact: true });
  await expect.element(react).toHaveAttribute("data-muted", "true");
  await expect.element(react).toHaveAttribute("opacity", "1");

  toggleCatalog("Official");

  const departing = () =>
    document.querySelector('.canvas-node[aria-label="React Client"]');

  await expect
    .poll(() => departing()?.getAttribute("aria-hidden"), { interval: 10 })
    .toBe("true");
  expect(departing()?.getAttribute("data-muted")).toBe("true");
  await expect.poll(departing).toBeNull();
});

test("uses a custom catalog's declared dependency when toggling sources", async () => {
  const url = new URL("/registry-test/custom/ext.json", window.location.origin);

  const search = new URLSearchParams([
    ["catalog", "official"],
    ["catalog", `ext=${url}`],
    [
      "catalog",
      `acme=${new URL("/registry-test/custom/acme.json", window.location.origin)}`,
    ],
  ]);

  await render(
    <MemoryRouter initialEntries={[`/explorer?${search}`]}>
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );

  const official = page.getByRole("checkbox", { name: "Official" });
  const extension = page.getByRole("checkbox", { name: "ext", exact: true });
  await expect
    .element(page.getByRole("button", { name: "Server", exact: true }))
    .toBeInTheDocument();
  toggleCatalog("Official");
  await expect.element(official).not.toBeChecked();
  toggleCatalog("ext");
  await expect.element(extension).toBeChecked();
  await expect.element(official).toBeChecked();
  await expect
    .element(page.getByRole("button", { name: "ext-auth module" }))
    .toBeVisible();

  toggleCatalog("acme");
  await expect
    .element(page.getByRole("alert").getByText(/Duplicate target kind/u))
    .toBeVisible();
  toggleCatalog("Official");
  await expect.element(extension).not.toBeChecked();
  await expect.element(official).not.toBeChecked();
});

test("does not restore disabled catalogs after a new source fails", async () => {
  const customUrl = new URL(
    "/registry-test/custom/missing.json",
    window.location.origin,
  );

  const search = new URLSearchParams({ name: "sample" });
  search.append("catalog", "official");
  search.append("catalog", `constructor=${customUrl}`);
  await render(
    <MemoryRouter initialEntries={[`/explorer?${search}`]}>
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  const server = page.getByRole("button", { name: "Server", exact: true });
  await expect.element(server).toBeInTheDocument();
  toggleCatalog("Official");
  await expect.element(server).not.toBeInTheDocument();

  toggleCatalog("constructor");
  await expect
    .element(page.getByRole("button", { name: "Retry" }))
    .toBeInTheDocument();
  await expect.element(server).not.toBeInTheDocument();
});

test("hides the Builder return link when exploring catalogs without a recipe", async () => {
  await render(
    <MemoryRouter initialEntries={["/explorer?catalog=official"]}>
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  await expect
    .element(page.getByRole("button", { name: "Server", exact: true }))
    .toBeInTheDocument();
  await expect
    .element(page.getByRole("link", { name: "Back to Builder" }))
    .not.toBeInTheDocument();
});

test("selects named package targets from a shared recipe", async () => {
  await render(
    <MemoryRouter
      initialEntries={[
        "/catalog-explorer?name=sample&target=package-ai%2Fai%3Apackage-ai-toolkit-math&target=package-db%2Fdb%3Apackage-db-sqlite",
      ]}
    >
      <div style={{ height: 720 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );
  const graph = page.getByRole("group", { name: "Catalog graph" });

  for (const name of ["AI Package", "Database Package"]) {
    await expect
      .element(graph.getByRole("button", { name, exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  }

  await expect
    .element(graph.getByRole("button", { name: "Shared Package", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
});

test("keeps the Lines of Code legend to scale when zooming and resizing", async () => {
  await render(
    <MemoryRouter initialEntries={["/explorer?catalog=official"]}>
      <div data-testid="explorer-viewport" style={{ width: 720, height: 620 }}>
        <CatalogExplorerRoute />
      </div>
    </MemoryRouter>,
  );

  const graph = page.getByRole("group", { name: "Catalog graph" });

  const legend = page.getByRole("img", {
    name: /^Lines of Code size references/,
  });

  await expect.element(legend).toBeVisible();

  const expectScaledLegend = () => {
    return expect
      .poll(() => {
        const svg = graph.element();
        const circle = legend.element().querySelector("circle");

        if (!(svg instanceof SVGSVGElement) || !circle) return 0;
        const graphScale = svg.getScreenCTM()?.a ?? 0;

        return circle.getBoundingClientRect().width / graphScale;
      })
      .toBeCloseTo(24);
  };

  await expectScaledLegend();
  const zoomIn = page.getByRole("button", { name: "Zoom in" }).element();

  if (!(zoomIn instanceof HTMLButtonElement))
    throw new Error("Missing zoom button");
  zoomIn.focus();
  await userEvent.keyboard("{Enter}");
  await expect
    .element(page.getByRole("button", { name: "Reset canvas view" }))
    .toHaveTextContent("125%");
  await expectScaledLegend();

  const viewport = page.getByTestId("explorer-viewport").element();

  if (!(viewport instanceof HTMLElement)) throw new Error("Missing viewport");
  viewport.style.width = "360px";
  await expect
    .poll(() => graph.element().getBoundingClientRect().width)
    .toBe(360);
  await expectScaledLegend();
});

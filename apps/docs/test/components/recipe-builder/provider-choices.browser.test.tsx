import { expect, test } from "@effect/vitest";
// @effect-diagnostics asyncFunction:off
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { RecipeBuilder } from "../../../app/components/recipe-builder/recipe-builder";
import "../../../app/app.css";

const openBuilder = async (...targets: ReadonlyArray<string>) => {
  const url = new URL(
    "/registry-test/custom/provider-flow.json",
    window.location.origin,
  );

  const params = new URLSearchParams({
    name: "report-app",
    catalog: `provider-flow=${url.href}`,
  });

  for (const target of targets) params.append("target", target);
  await render(
    <MemoryRouter initialEntries={[`/builder?${params}`]}>
      <RecipeBuilder />
    </MemoryRouter>,
  );
  await page.getByRole("button", { name: "Load these catalogs" }).click();
  await page.getByRole("button", { name: /Targets & files/u }).click();
};

const openTarget = async (name: string, kind: string) => {
  const row = page.getByRole("button", {
    name: `Configure modules for ${name}, ${kind}`,
  });

  await expect.element(row).toBeVisible();

  if (row.element().getAttribute("aria-expanded") === "false")
    await row.click();

  return page.getByRole("listitem").filter({ has: row });
};

const command = () =>
  page.getByLabelText("Command to run locally").element().textContent;

const copyCommand = page.getByRole("button", { name: "Copy command" });

test("chooses and switches a compatible provider on the required target", async () => {
  await openBuilder("report/");
  await openTarget("report", "report");
  await page.getByText("Export Report", { exact: true }).click();

  const output = await openTarget("results", "output");
  const format = output.getByRole("group", { name: "Output format" });
  const html = format.getByRole("radio", { name: "HTML Export", exact: true });

  const plain = format.getByRole("radio", {
    name: "Plain-text Export",
    exact: true,
  });

  await expect.element(html).toBeEnabled();
  await expect.element(plain).toBeEnabled();
  await expect.poll(() => format.getByRole("radio").elements()).toHaveLength(2);
  await expect.element(copyCommand).toBeDisabled();

  await html.click();
  await expect.element(html).toBeChecked();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("output/results:output-html");
  await expect.element(plain).toBeEnabled();

  await expect.element(html).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(plain).toBeChecked();
  await expect.element(plain).toHaveFocus();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("output/results:output-text");
  await expect.poll(command).not.toContain("output-html");
  const report = await openTarget("report", "report");
  await expect
    .element(report.getByRole("checkbox", { name: /^Export Report/u }))
    .toBeChecked();
});

test("keeps a concrete provider locked while another target requires it", async () => {
  await openBuilder("report/:report-pin-html", "output/results:output-html");
  await expect.element(copyCommand).toBeEnabled();
  const output = await openTarget("results", "output");
  await expect
    .element(output.getByRole("radio", { name: "HTML Export", exact: true }))
    .toBeChecked();
  await expect
    .element(
      output.getByRole("radio", { name: "Plain-text Export", exact: true }),
    )
    .toBeDisabled();

  await openTarget("report", "report");
  await page.getByText("Pin HTML Export", { exact: true }).click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).not.toContain("report-pin-html");
  await openTarget("results", "output");
  await expect
    .element(
      output.getByRole("radio", { name: "Plain-text Export", exact: true }),
    )
    .toBeEnabled();
});

test("selects database providers on two independent targets", async () => {
  await openBuilder("report/");
  const report = await openTarget("report", "report");
  await report.getByText("Collect Records", { exact: true }).click();
  const records = await openTarget("records", "records");
  await records
    .getByRole("radio", { name: "Local records", exact: true })
    .click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("records-local");

  await openTarget("report", "report");
  await report.getByText("Generate Archive", { exact: true }).click();
  const archive = await openTarget("archive", "archive");
  await archive
    .getByRole("radio", { name: "Archive storage", exact: true })
    .click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("archive-storage");
  await expect.poll(command).toContain("records-local");

  await openTarget("report", "report");
  await expect
    .element(report.getByRole("checkbox", { name: /^Collect Records/u }))
    .toBeChecked();
  await expect
    .element(report.getByRole("checkbox", { name: /^Generate Archive/u }))
    .toBeChecked();
});

test("recovers from a provider ambiguity on the workspace", async () => {
  await openBuilder("report/:report-policy");
  const policy = page.getByRole("group", { name: "Report policy" });
  await expect.element(copyCommand).toBeDisabled();
  await policy.getByRole("radio", { name: "Local report policy" }).click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("workspace-policy-local");
  await expect.poll(command).toContain("report-policy");
  await expect
    .element(page.getByRole("checkbox", { name: /^Report summary/u }))
    .not.toBeInTheDocument();
  await policy.getByRole("radio", { name: "Central report policy" }).click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("workspace-policy-central");
  await expect.poll(command).not.toContain("workspace-policy-local");
});

test("reuses a selected database provider without an advertised label", async () => {
  await openBuilder("report/", "records/records:records-cached");
  const report = await openTarget("report", "report");
  await report.getByText("Collect Records", { exact: true }).click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("report-collect");
  await expect.poll(command).toContain("records-cached");
  await expect.poll(command).not.toContain("records-local");
});

test("replaces an existing provider with an advertised database provider", async () => {
  await openBuilder("report/:report-collect", "records/records:records-cached");
  await expect.element(copyCommand).toBeEnabled();
  const records = await openTarget("records", "records");
  await records
    .getByRole("radio", { name: "Local records", exact: true })
    .click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("records-local");
  await expect.poll(command).not.toContain("records-cached");
  const report = await openTarget("report", "report");
  await expect
    .element(report.getByRole("checkbox", { name: /^Collect Records/u }))
    .toBeChecked();
});

test("shows and locks the provider already required by another target", async () => {
  await openBuilder("report/:report-pin-records");
  await expect.element(copyCommand).toBeEnabled();
  const records = await openTarget("records", "records");
  await expect
    .element(records.getByRole("radio", { name: "Cached records" }))
    .toBeChecked();
  await expect
    .element(records.getByRole("radio", { name: "Local records" }))
    .toBeDisabled();
});

test("switches from two providers to one that supplies both capabilities", async () => {
  await openBuilder(
    "document/manual:document-export,document-renderer,document-compressor",
  );
  await expect.element(copyCommand).toBeEnabled();
  const document = await openTarget("manual", "document");
  const rendering = document.getByRole("group", { name: "Document rendering" });

  const compression = document.getByRole("group", {
    name: "Document compression",
  });

  await rendering.getByRole("radio", { name: "Combined processor" }).click();
  await expect
    .element(compression.getByRole("radio", { name: "Combined processor" }))
    .toBeChecked();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("document-combined");
  await expect.poll(command).not.toMatch(/document-(?:renderer|compressor)/u);
  await expect
    .element(document.getByRole("checkbox", { name: /^Export Document/u }))
    .toBeChecked();
});

test("refreshes staged database options after a runtime change", async () => {
  await openBuilder("report/");
  const report = await openTarget("report", "report");
  await report.getByText("Collect Records", { exact: true }).click();
  const records = await openTarget("records", "records");
  await expect
    .element(records.getByRole("radio", { name: "Node records" }))
    .toBeDisabled();
  await page.getByRole("button", { name: /Project setup/u }).click();
  await page.getByRole("button", { name: "Node", exact: true }).click();
  await page.getByRole("button", { name: /Targets & files/u }).click();
  await openTarget("records", "records");
  await records.getByRole("radio", { name: "Node records" }).click();
  await expect.element(copyCommand).toBeEnabled();
  await expect.poll(command).toContain("records-node");
  await expect.poll(command).toContain("report-collect");
});

test("drops a pending database choice when the requesting target is removed", async () => {
  await openBuilder("report/");
  const report = await openTarget("report", "report");
  await report.getByText("Collect Records", { exact: true }).click();
  await openTarget("records", "records");
  await expect.element(copyCommand).toBeDisabled();

  await openTarget("report", "report");
  await report.getByText("Target settings", { exact: true }).click();
  await report
    .getByRole("button", { name: "Remove target report", exact: true })
    .click();
  await expect
    .element(
      page.getByRole("button", {
        name: "Configure modules for records, records",
      }),
    )
    .not.toBeInTheDocument();
  await expect.element(copyCommand).toBeEnabled();
});

// Browser interaction callbacks use the async APIs exposed by Vitest Browser Mode.
// @effect-diagnostics asyncFunction:off
import { afterEach, expect, test, vi } from "@effect/vitest";
import { MDXProvider } from "@mdx-js/react";
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { proseComponents } from "../../app/components/prose-components";
import UseWithCodingAgentsRoute from "../../app/routes/use-with-coding-agents";

afterEach(() => vi.restoreAllMocks());

test("copies the displayed agent prompt after retrying a clipboard denial", async () => {
  const clipboard = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValueOnce(new Error("Denied"))
    .mockResolvedValue();

  await render(
    <MemoryRouter>
      <MDXProvider components={proseComponents}>
        <UseWithCodingAgentsRoute />
      </MDXProvider>
    </MemoryRouter>,
  );

  const section = page.getByRole("region", {
    name: "Give your coding agent a starting point",
  });

  const prompt = section.getByRole("blockquote");
  await expect.element(prompt).toBeVisible();
  const status = section.getByRole("status");
  const text = prompt.element().textContent;

  await section.getByRole("button", { name: "Copy agent prompt" }).click();
  await expect
    .element(status)
    .toHaveTextContent(
      "Could not copy the prompt. Select and copy the text above.",
    );
  expect(clipboard).toHaveBeenNthCalledWith(1, text);

  await section.getByRole("button", { name: "Try copying again" }).click();
  await expect
    .element(section.getByRole("button", { name: "Copied", exact: true }))
    .toBeVisible();
  await expect
    .element(status)
    .toHaveTextContent("Agent prompt copied to the clipboard.");
  expect(clipboard).toHaveBeenNthCalledWith(2, text);
});

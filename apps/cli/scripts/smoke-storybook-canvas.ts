import { chromium, type Browser, type Page } from "playwright";

const baseUrl = "http://127.0.0.1:6007";
const storyId = "components-textinput--project-name";

const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 844 },
] as const;

const waitForTerminalText = async (page: Page, text: string) => {
  try {
    await page
      .locator("[data-terminal-session] .xterm-rows")
      .filter({ hasText: text })
      .first()
      .waitFor({ state: "visible", timeout: 15_000 });
  } catch {
    throw new Error(`Timed out waiting for terminal text: ${text}`);
  }
};

const checkViewport = async (
  browser: Browser,
  viewport: (typeof viewports)[number],
) => {
  const page = await browser.newPage({
    viewport: { width: viewport.width, height: viewport.height },
  });

  const browserErrors: Array<string> = [];

  page.on("pageerror", (error) => {
    browserErrors.push(error.message);
  });

  try {
    await page.goto(`${baseUrl}/iframe.html?id=${storyId}&viewMode=story`, {
      waitUntil: "domcontentloaded",
    });

    const terminal = page.locator("section.effect-boxes-program");

    await terminal.waitFor({ state: "visible" });
    await waitForTerminalText(page, "What is your project name?");

    const input = terminal.locator(".xterm-helper-textarea");

    await input.focus();
    await page.keyboard.type("my-app");
    await page.keyboard.press("Enter");

    await waitForTerminalText(page, "my-app");
    await waitForTerminalText(page, "✔");

    const terminalError = terminal.locator('[role="alert"]');

    if (await terminalError.isVisible()) {
      throw new Error(
        `Terminal error at ${viewport.name} width: ${await terminalError.innerText()}`,
      );
    }

    const storybookError = page.locator("#error-message");

    if (await storybookError.isVisible()) {
      throw new Error(
        `Storybook error at ${viewport.name} width: ${await storybookError.innerText()}`,
      );
    }

    if (browserErrors.length > 0) {
      throw new Error(
        `Uncaught browser error at ${viewport.name} width: ${browserErrors.join("; ")}`,
      );
    }
  } finally {
    await page.close();
  }
};

const browser = await chromium.launch();

try {
  for (const viewport of viewports) {
    await checkViewport(browser, viewport);
  }

  process.stdout.write(
    `Storybook canvas smoke test passed at ${viewports.map((viewport) => `${viewport.name} (${viewport.width}px)`).join(" and ")} widths.\n`,
  );
} finally {
  await browser.close();
}

import { expect, waitFor } from "storybook/test";
import { ThemeToggle } from "~/components/atoms/theme-toggle";
import preview from "../../../.storybook/preview";

/**
 * Switches the `.dark` class on the document root and remembers the choice in
 * localStorage. Storybook saves its own preference separately from the docs.
 */
const meta = preview.meta({
  id: "ui-themetoggle",
  title: "atoms/ThemeToggle",
  component: ThemeToggle,
  tags: ["autodocs"],
  beforeEach: () => {
    const root = document.documentElement;
    const dark = root.classList.contains("dark");
    const theme = root.dataset["theme"];
    const stored = localStorage.getItem("storybook.theme");

    return () => {
      root.classList.toggle("dark", dark);

      if (theme === undefined) delete root.dataset["theme"];
      else root.dataset["theme"] = theme;

      if (stored === null) localStorage.removeItem("storybook.theme");
      else localStorage.setItem("storybook.theme", stored);
    };
  },
});

export const Default = meta.story({});

export const ShouldRememberTheme = meta.story({
  tags: ["!dev", "!autodocs"],
  globals: { theme: "light" },
  play: async ({ canvas, userEvent }) => {
    const docsTheme = localStorage.getItem("theme");

    const toggle = await canvas.findByRole("button", {
      name: "Switch to dark mode",
    });

    await userEvent.click(toggle);
    await expect(toggle).toHaveAccessibleName("Switch to light mode");
    await waitFor(async () => {
      await expect(document.documentElement).toHaveClass("dark");
      await expect(localStorage.getItem("storybook.theme")).toBe("dark");
      await expect(localStorage.getItem("theme")).toBe(docsTheme);
    });
  },
});

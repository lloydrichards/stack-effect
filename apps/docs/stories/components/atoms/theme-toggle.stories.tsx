import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { ThemeToggle } from "~/components/atoms/theme-toggle";

/**
 * Switches the `.dark` class on the document root and remembers the choice in
 * localStorage. In Storybook it overrides the toolbar theme until you change
 * the toolbar again.
 */
const meta = {
  id: "ui-themetoggle",
  title: "atoms/ThemeToggle",
  component: ThemeToggle,
  tags: ["autodocs"],
  beforeEach: () => {
    const root = document.documentElement;
    const dark = root.classList.contains("dark");
    const theme = root.dataset["theme"];
    const stored = localStorage.getItem("theme");

    return () => {
      root.classList.toggle("dark", dark);

      if (theme === undefined) delete root.dataset["theme"];
      else root.dataset["theme"] = theme;

      if (stored === null) localStorage.removeItem("theme");
      else localStorage.setItem("theme", stored);
    };
  },
} satisfies Meta<typeof ThemeToggle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ShouldRememberTheme: Story = {
  tags: ["!dev", "!autodocs"],
  globals: { theme: "light" },
  play: async ({ canvas, userEvent }) => {
    const toggle = await canvas.findByRole("button", {
      name: "Switch to dark mode",
    });

    await userEvent.click(toggle);
    await expect(toggle).toHaveAccessibleName("Switch to light mode");
    await waitFor(async () => {
      await expect(document.documentElement).toHaveClass("dark");
      await expect(localStorage.getItem("theme")).toBe("dark");
    });
  },
};

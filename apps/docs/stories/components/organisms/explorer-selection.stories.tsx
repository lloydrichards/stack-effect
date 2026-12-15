import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withDocProse } from "../../../.storybook/with-doc-prose";
import Vite from "./__fixtures__/vite.mdx";
import viteSource from "./__fixtures__/vite.mdx?raw";
import WebFetch from "./__fixtures__/web-fetch.mdx";
import webFetchSource from "./__fixtures__/web-fetch.mdx?raw";

/** Show selected targets and their automatic requirements, then open the same selection in Explorer. */
const meta = {
  title: "organisms/ExplorerSelection",
  // The manifest would show private fixture imports instead of the authored MDX.
  tags: ["!manifest"],
  parameters: { layout: "padded", controls: { disable: true } },
  decorators: [withDocProse],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Show how a Labs module pulls in requirements from Official. */
export const Default: Story = {
  name: "Web Fetch across catalogs",
  parameters: { docs: { source: { language: "mdx", code: webFetchSource } } },
  render: () => <WebFetch />,
  play: async ({ canvas, userEvent }) => {
    const tree = canvas.getByRole("list", { name: "Selection branches" });
    await expect(tree).toHaveTextContent("AI Chat Service");
    await expect(
      canvas.getAllByRole("img", {
        name: "Automatically included requirement",
      }),
    ).toHaveLength(3);
    await userEvent.tab();
    await expect(
      canvas.getByRole("link", { name: "Open in Explorer" }),
    ).toHaveFocus();
  },
};

/** Compare the targets that use the same Vite configuration. */
export const SharedPreset: Story = {
  name: "One preset, three targets",
  parameters: { docs: { source: { language: "mdx", code: viteSource } } },
  render: () => <Vite />,
  play: async ({ canvas }) => {
    const tree = canvas.getByRole("list", { name: "Selection branches" });
    await expect(tree).toHaveTextContent("Foldkit");
    await expect(tree).toHaveTextContent("React");
    await expect(tree).toHaveTextContent("Documentation");
    await expect(
      canvas.queryByRole("img", { name: "Automatically included requirement" }),
    ).toBeNull();
  },
};

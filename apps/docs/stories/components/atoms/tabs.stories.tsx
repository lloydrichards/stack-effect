import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "~/components/atoms/tabs";

/**
 * Switch between related views of the same project.
 */
const meta = {
  id: "ui-base-tabs",
  title: "atoms/Tabs",
  component: Tabs,
  tags: ["autodocs"],
  args: {
    defaultValue: "targets",
    className: "w-full max-w-96",
  },
  render: (args) => (
    <Tabs {...args}>
      <TabsList className="grid grid-cols-2">
        <TabsTrigger value="targets">Targets</TabsTrigger>
        <TabsTrigger value="modules">Modules</TabsTrigger>
      </TabsList>
      <TabsContent value="targets">React client and HTTP server</TabsContent>
      <TabsContent value="modules">
        HTTP API Endpoints and Todo List
      </TabsContent>
    </Tabs>
  ),
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof Tabs>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Open the modules tab to see which features the targets use.
 */
export const Default: Story = {};

export const ShouldChangeTabs: Story = {
  name: "should change the content when clicking a tab",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, step, userEvent }) => {
    const tabs = await canvas.findAllByRole("tab");

    for (const [i, tab] of tabs.entries()) {
      await step(`click the '${tab.innerText}' tab`, async () => {
        await userEvent.click(tab);
        await waitFor(() =>
          expect(tab).toHaveAttribute("aria-selected", "true"),
        );
        await expect(
          canvas.getByRole("tabpanel", { name: tab.innerText }),
        ).toBeVisible();
      });

      await step("check other tabs are not selected", async () => {
        for (const [j, other] of tabs.entries()) {
          if (j !== i) {
            await expect(other).toHaveAttribute("aria-selected", "false");
            await waitFor(() =>
              expect(
                canvas.queryByRole("tabpanel", {
                  name: other.innerText,
                }),
              ).toBeNull(),
            );
          }
        }
      });
    }
  },
};

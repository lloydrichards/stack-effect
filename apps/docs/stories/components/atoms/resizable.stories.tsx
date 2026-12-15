import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "~/components/atoms/resizable";

/**
 * Accessible resizable panel groups and layouts with keyboard support.
 */
const meta = {
  id: "ui-base-resizablepanelgroup",
  title: "atoms/ResizablePanelGroup",
  component: ResizablePanelGroup,
  tags: ["autodocs"],
  argTypes: {
    onLayoutChange: {
      control: false,
    },
  },
  args: {
    onLayoutChange: fn(),
    className: "mx-auto h-50 max-w-96 rounded-lg border",
    orientation: "horizontal",
  },
  render: (args) => (
    <ResizablePanelGroup {...args}>
      <ResizablePanel defaultSize="50%">
        <div className="flex h-full items-center justify-center p-6">
          <span className="font-semibold">One</span>
        </div>
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel defaultSize="50%">
        <ResizablePanelGroup orientation="vertical">
          <ResizablePanel defaultSize="25%">
            <div className="flex h-full items-center justify-center p-2">
              <span className="font-semibold">Two</span>
            </div>
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize="75%">
            <div className="flex h-full items-center justify-center p-2">
              <span className="font-semibold">Three</span>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </ResizablePanel>
    </ResizablePanelGroup>
  ),
} satisfies Meta<typeof ResizablePanelGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Nest a vertical group inside a horizontal panel to create three adjustable views.
 */
export const Default: Story = {};

/** Use `withHandle` to show a grip on the divider. */
export const VisibleHandle: Story = {
  render: (args) => (
    <ResizablePanelGroup {...args}>
      <ResizablePanel defaultSize="50%">
        <div className="flex h-full items-center justify-center p-6">
          Sidebar
        </div>
      </ResizablePanel>
      <ResizableHandle withHandle aria-label="Resize panels" />
      <ResizablePanel defaultSize="50%">
        <div className="flex h-full items-center justify-center p-6">
          Content
        </div>
      </ResizablePanel>
    </ResizablePanelGroup>
  ),
};

export const ShouldResizeWithKeyboard: Story = {
  ...VisibleHandle,
  tags: ["!dev", "!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    const handle = canvas.getByRole("separator", { name: "Resize panels" });
    await userEvent.tab();
    await expect(handle).toHaveFocus();
    const sidebar = canvas.getByText("Sidebar");
    const width = sidebar.getBoundingClientRect().width;
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() =>
      expect(sidebar.getBoundingClientRect().width).toBeGreaterThan(width),
    );
    await expect(args.onLayoutChange).toHaveBeenCalled();
  },
};

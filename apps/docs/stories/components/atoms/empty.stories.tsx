import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileCode2 } from "lucide-react";
import { Empty, EmptyDescription, EmptyMedia } from "~/components/atoms/empty";
import { Spinner } from "~/components/atoms/spinner";

/** Explain why a region has no content and what the user can expect next. */
const meta = {
  id: "ui-base-empty",
  title: "atoms/Empty",
  component: Empty,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Empty>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Tell the user what they need to complete before the preview can start. */
export const Default: Story = {
  name: "Missing selection",
  render: () => (
    <Empty role="status" aria-live="polite" aria-busy={false}>
      <EmptyMedia variant="icon">
        <FileCode2 />
      </EmptyMedia>
      <EmptyDescription>
        Complete the Selection to generate the repository preview.
      </EmptyDescription>
    </Empty>
  ),
};

/** Use a spinner and mark the status as busy while the preview is generating. */
export const GeneratingPreview: Story = {
  render: () => (
    <Empty role="status" aria-live="polite" aria-busy>
      <EmptyMedia variant="icon">
        <Spinner />
      </EmptyMedia>
      <EmptyDescription>Generating the repository preview…</EmptyDescription>
    </Empty>
  ),
};

/** Explain the result when the preview finishes with no generated files. */
export const NoFilesGenerated: Story = {
  render: () => (
    <Empty>
      <EmptyMedia variant="icon">
        <FileCode2 />
      </EmptyMedia>
      <EmptyDescription>
        The preview completed without generating any files.
      </EmptyDescription>
    </Empty>
  ),
};

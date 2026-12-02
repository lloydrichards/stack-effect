import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileCode2 } from "lucide-react";
import { Empty, EmptyDescription, EmptyMedia } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";

/** Explain why the repository file list is empty, including while the preview is busy. */
const meta = {
  id: "ui-base-empty",
  title: "ui/Empty",
  component: Empty,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Empty>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Use a live status while waiting for files. A completed empty result needs a plain description. */
export const Default: Story = {
  name: "Repository preview states",
  render: () => (
    <div className="grid gap-3 md:grid-cols-3">
      <Empty role="status" aria-live="polite" aria-busy={false}>
        <EmptyMedia variant="icon">
          <FileCode2 />
        </EmptyMedia>
        <EmptyDescription>
          Complete the Selection to generate the repository preview.
        </EmptyDescription>
      </Empty>
      <Empty role="status" aria-live="polite" aria-busy>
        <EmptyMedia variant="icon">
          <Spinner />
        </EmptyMedia>
        <EmptyDescription>Generating the repository preview…</EmptyDescription>
      </Empty>
      <Empty>
        <EmptyMedia variant="icon">
          <FileCode2 />
        </EmptyMedia>
        <EmptyDescription>
          The preview completed without generating any files.
        </EmptyDescription>
      </Empty>
    </div>
  ),
};

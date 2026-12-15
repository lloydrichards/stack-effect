import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check } from "lucide-react";
import { expect, fn } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { Button, buttonVariants } from "~/components/atoms/button";
import { InlineMetadata } from "~/components/atoms/inline-metadata";
import { SetupSummary } from "~/components/recipe-builder/setup-summary";
import renderSources from "./setup-summary.stories.tsx?story-renders";

type StoryArgs = {
  projectName: string;
  runtime: string;
  onEditSetup: () => void;
};

const meta = {
  title: "recipe-builder/SetupSummary",
  tags: ["!autodocs"],
  parameters: {
    layout: "padded",
    controls: { disableSaveFromUI: false },
    viewport: {
      options: {
        mobile: MINIMAL_VIEWPORTS.mobile2,
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
    docs: { source: { code: renderSources["RenderSetupSummary"] } },
  },
  args: { projectName: "my-effect-app", runtime: "bun", onEditSetup: fn() },
  render: function RenderSetupSummary({ projectName, runtime, onEditSetup }) {
    return (
      <SetupSummary>
        <InlineMetadata>
          <Check data-icon="inline-start" aria-hidden="true" />
          <span className="truncate">{projectName}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{runtime}</span>
        </InlineMetadata>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href="#repository-files"
            target="_self"
            className={buttonVariants({
              variant: "link",
              size: "sm",
              className: "lg:hidden",
            })}
          >
            View files
          </a>
          <Button variant="ghost" size="sm" onClick={onEditSetup}>
            Edit setup
          </Button>
        </div>
      </SetupSummary>
    );
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Review project setup beside the generated repository. */
export const Default: Story = {
  globals: { viewport: { value: "desktop", isRotated: false } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit setup" }));
    await expect(args.onEditSetup).toHaveBeenCalledOnce();
  },
};

/** Keep the runtime and actions visible beside a long name on mobile. */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile", isRotated: false } },
  args: { projectName: "my-effect-app-with-a-long-project-name" },
  decorators: (Story) => (
    <>
      <Story />
      <h2 id="repository-files" tabIndex={-1} className="mt-16">
        Generated repository
      </h2>
    </>
  ),
};

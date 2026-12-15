import {
  Controls,
  Description,
  Primary,
  Title,
} from "@storybook/addon-docs/blocks";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo } from "react";
import { expect, waitFor, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { TableOfContents } from "~/components/molecules/table-of-contents";
import { useActiveHeading } from "~/hooks/use-active-heading";
import renderSources from "./table-of-contents.stories.tsx?story-renders";

/**
 * Page navigation built from the MDX headings. Wrap the document in
 * `TableOfContents`. It shows a collapsible above the content below 60rem of
 * available width and a sticky rail at 60rem and wider.
 * Match each `toc` entry's `id` to a heading on the page. Use `useActiveHeading`
 * with those IDs to track the current heading and pass it as `activeId`.
 */
const meta = {
  title: "molecules/TableOfContents",
  component: TableOfContents,
  parameters: {
    layout: "fullscreen",
    docs: {
      source: { code: renderSources["RenderTableOfContents"] },
      page: () => (
        <>
          <Title />
          <Description />
          <p>
            This example uses the mobile layout.{" "}
            <a
              href="./?path=/story/molecules-tableofcontents--desktop-rail"
              target="_top"
            >
              Open the desktop rail
            </a>
          </p>
          <Primary />
          <Controls />
        </>
      ),
    },
    viewport: {
      options: {
        mobile2: MINIMAL_VIEWPORTS.mobile2,
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
  },
  args: {
    activeId: "",
    children: null,
    toc: [
      { id: "install", value: "Install", depth: 2 },
      { id: "choose-targets", value: "Choose targets", depth: 3 },
      { id: "next-steps", value: "Next steps", depth: 2 },
    ],
  },
  argTypes: { activeId: { control: false }, children: { control: false } },
  render: function RenderTableOfContents({ toc }) {
    const headingIds = useMemo(() => toc.map(({ id }) => id), [toc]);
    const activeId = useActiveHeading(headingIds);

    return (
      <main className="p-4">
        <TableOfContents toc={toc} activeId={activeId}>
          <section
            aria-label="Example document"
            className="h-80 overflow-y-auto rounded-md border p-4 pb-60"
            tabIndex={0}
          >
            <h1 className="mb-12 text-2xl font-semibold">Getting started</h1>
            {toc.map(({ id, value, depth }) => {
              const Heading = depth === 4 ? "h4" : depth === 3 ? "h3" : "h2";

              return (
                <Heading
                  key={id}
                  id={id}
                  className="mb-16 scroll-m-20 text-lg font-semibold last:mb-0"
                >
                  {value}
                </Heading>
              );
            })}
          </section>
        </TableOfContents>
      </main>
    );
  },
} satisfies Meta<typeof TableOfContents>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Open the list above the article to jump to a heading. */
export const Mobile: Story = {
  decorators: (Story) => (
    <div className="max-w-sm">
      <Story />
    </div>
  ),
  globals: { viewport: { value: "mobile2", isRotated: false } },
};

export const ShouldCloseOnNavigation: Story = {
  ...Mobile,
  name: "closes and moves focus to the selected heading",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const navigation = within(
      canvas.getByRole("navigation", { name: "On this page" }),
    );

    const trigger = navigation.getByRole("button", { name: "On this page" });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const article = canvas.getByRole("region", { name: "Example document" });
    const heading = canvas.getByRole("heading", { name: "Next steps" });
    const previousUrl = window.location.href;
    const previousState = window.history.state;
    const navigationState = { tocStory: true };
    window.history.replaceState(navigationState, "", previousUrl);

    try {
      navigation.getByRole("link", { name: "Next steps" }).focus();
      await userEvent.keyboard("{Enter}");
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(heading).toHaveFocus();
      await expect(window.location.hash).toBe("#next-steps");
      await expect(window.history.state).toEqual(navigationState);
      await waitFor(() =>
        expect(
          heading.getBoundingClientRect().top -
            article.getBoundingClientRect().top -
            article.clientTop,
        ).toBeCloseTo(80),
      );
    } finally {
      window.history.replaceState(previousState, "", previousUrl);
    }
  },
};

/** Keep the links beside the document while scrolling through a wide page. */
export const DesktopRail: Story = {
  globals: { viewport: { value: "desktop", isRotated: false } },
};

export const ShouldTrackActiveHeading: Story = {
  ...DesktopRail,
  name: "switches layout with the container and tracks the current heading",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas, userEvent }) => {
    const preview = canvas.getByRole("main");
    preview.style.maxWidth = "48rem";

    try {
      await expect(
        canvas.getByRole("button", { name: "On this page" }),
      ).toBeVisible();
    } finally {
      preview.style.removeProperty("max-width");
    }

    await expect(
      canvas.queryByRole("button", { name: "On this page" }),
    ).not.toBeInTheDocument();

    const navigation = within(
      canvas.getByRole("navigation", { name: "On this page" }),
    );

    const install = navigation.getByRole("link", { name: "Install" });

    const chooseTargets = navigation.getByRole("link", {
      name: "Choose targets",
    });

    const previousUrl = window.location.href;
    const previousState = window.history.state;

    try {
      await waitFor(() =>
        expect(install).toHaveAttribute("aria-current", "location"),
      );
      await userEvent.click(chooseTargets);
      await waitFor(() =>
        expect(chooseTargets).toHaveAttribute("aria-current", "location"),
      );
      await expect(install).not.toHaveAttribute("aria-current");
    } finally {
      window.history.replaceState(previousState, "", previousUrl);
    }
  },
};

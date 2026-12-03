import {
  Controls,
  Description,
  Primary,
  Title,
} from "@storybook/addon-docs/blocks";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { TableOfContents } from "~/components/molecules/table-of-contents";
import { useActiveHeading } from "~/hooks/use-active-heading";

const toc = [
  { id: "install", value: "Install", depth: 2 },
  { id: "choose-targets", value: "Choose targets", depth: 3 },
  { id: "next-steps", value: "Next steps", depth: 2 },
];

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
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      source: {
        language: "tsx",
        code: `const toc = [
  { id: "install", value: "Install", depth: 2 },
  { id: "choose-targets", value: "Choose targets", depth: 3 },
];

<TableOfContents toc={toc} activeId="install">
  <h2 id="install">Install</h2>
  <h3 id="choose-targets">Choose targets</h3>
</TableOfContents>`,
      },
      page: () => (
        <>
          <Title />
          <Description />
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
  argTypes: { activeId: { control: false }, children: { control: false } },
  args: {
    activeId: "",
    children: null,
    toc,
  },
  render: ({ toc, activeId }) => (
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
  ),
  decorators: [
    (Story, { args }) => {
      const headingIds = useMemo(
        () => args.toc.map(({ id }) => id),
        [args.toc],
      );

      const activeId = useActiveHeading(headingIds);

      return (
        <main className="p-4">
          <Story args={{ ...args, activeId }} />
        </main>
      );
    },
  ],
} satisfies Meta<typeof TableOfContents>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2", isRotated: false } },
};

export const ShouldCloseOnNavigation: Story = {
  ...Mobile,
  name: "closes and moves focus to the selected heading",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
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

export const DesktopRail: Story = {
  globals: { viewport: { value: "desktop", isRotated: false } },
};

export const ShouldTrackActiveHeading: Story = {
  ...DesktopRail,
  name: "switches layout with the container and tracks the current heading",
  tags: ["!dev", "!autodocs"],
  play: async ({ canvas }) => {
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

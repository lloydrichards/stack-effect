import { GithubIcon } from "~/components/atoms/icons";
import preview from "../../../.storybook/preview";

/**
 * Brand icons that lucide does not ship. They inherit `currentColor` and
 * accept SVG props.
 */
const meta = preview.meta({
  id: "ui-icons",
  title: "atoms/Icons",
  component: GithubIcon,
  tags: ["autodocs"],
  args: { className: "size-6" },
});

export const Github = meta.story({ name: "GitHub" });

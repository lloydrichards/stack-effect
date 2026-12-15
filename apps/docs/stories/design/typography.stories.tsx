import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/atoms/table";

type TypographyProperty =
  | "fontFamily"
  | "fontSize"
  | "fontWeight"
  | "letterSpacing";

type Typography = {
  name: string;
  value: string;
};

const TypographyRow = ({
  value,
  name,
  styleKey,
  children,
}: {
  value: string;
  name: string;
  styleKey: TypographyProperty;
  children?: ReactNode;
}) => {
  const style = window.getComputedStyle(document.body);
  const styleValue = style.getPropertyValue(value);

  return (
    <TableRow>
      <TableCell>{name}</TableCell>
      <TableCell>
        {styleValue.split(",").map((v, idx) => (
          // oxlint-disable-next-line react/no-array-index-key -- CSS font stacks can repeat a name at different positions.
          <p key={`prop-${idx}`}>{v}</p>
        ))}
      </TableCell>
      <TableCell>
        <div style={{ [styleKey]: styleValue }} className="line-clamp-1">
          {children}
        </div>
      </TableCell>
    </TableRow>
  );
};

/**
 * Typography tokens for the design system.
 */
const meta = {
  id: "design-base-typography",
  title: "design/Typography",
  parameters: { controls: { include: ["children"] } },
  args: {
    children: "Build your first project",
  },
  render: (args) => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Property</TableHead>
          <TableHead>
            <span className="sr-only">Preview</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {args.property.map(({ name, value }) => (
          <TypographyRow
            key={name}
            name={name}
            value={value}
            styleKey={args.styleKey}
          >
            {args.children}
          </TypographyRow>
        ))}
      </TableBody>
    </Table>
  ),
} satisfies Meta<{
  children: string;
  styleKey: TypographyProperty;
  property: Array<Typography>;
}>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Font family tokens for the design system.
 */
export const FontFamily: Story = {
  args: {
    styleKey: "fontFamily",
    property: [
      { name: "Body", value: "--font-sans" },
      { name: "Heading", value: "--font-heading" },
      { name: "Terminal", value: "--font-terminal" },
      { name: "serif", value: "--font-serif" },
      { name: "mono", value: "--font-mono" },
    ],
  },
};

/**
 * Font size tokens for the design system.
 */
export const FontSize: Story = {
  args: {
    styleKey: "fontSize",
    property: [
      { name: "xs", value: "--text-xs" },
      { name: "sm", value: "--text-sm" },
      { name: "base", value: "--text-base" },
      { name: "lg", value: "--text-lg" },
      { name: "xl", value: "--text-xl" },
      { name: "2xl", value: "--text-2xl" },
      { name: "3xl", value: "--text-3xl" },
      { name: "4xl", value: "--text-4xl" },
      { name: "5xl", value: "--text-5xl" },
      { name: "6xl", value: "--text-6xl" },
    ],
  },
};

/**
 * Font weight tokens for the design system.
 */
export const FontWeight: Story = {
  args: {
    styleKey: "fontWeight",
    property: [
      { name: "thin", value: "--font-weight-thin" },
      { name: "extralight", value: "--font-weight-extralight" },
      { name: "light", value: "--font-weight-light" },
      { name: "normal", value: "--font-weight-normal" },
      { name: "medium", value: "--font-weight-medium" },
      { name: "semibold", value: "--font-weight-semibold" },
      { name: "bold", value: "--font-weight-bold" },
      { name: "extrabold", value: "--font-weight-extrabold" },
      { name: "black", value: "--font-weight-black" },
    ],
  },
};

/**
 * Letter Spacing tokens for the design system.
 */
export const LetterSpacing: Story = {
  args: {
    styleKey: "letterSpacing",
    property: [
      { name: "tighter", value: "--tracking-tighter" },
      { name: "tight", value: "--tracking-tight" },
      { name: "normal", value: "--tracking-normal" },
      { name: "wide", value: "--tracking-wide" },
      { name: "wider", value: "--tracking-wider" },
      { name: "widest", value: "--tracking-widest" },
    ],
  },
};

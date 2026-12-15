import { expect } from "storybook/test";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/atoms/table";
import preview from "../../../.storybook/preview";

/** Compare structured values with a caption and explicit row and column headers. */
const meta = preview.meta({
  title: "atoms/Table",
  component: Table,
  parameters: { controls: { disable: true } },
  render: () => (
    <Table>
      <TableCaption>Generated workspace packages</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Package</TableHead>
          <TableHead scope="col">Directory</TableHead>
          <TableHead scope="col">Role</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableHead scope="row">React client</TableHead>
          <TableCell>
            <code>apps/web</code>
          </TableCell>
          <TableCell>Calls the HTTP API</TableCell>
        </TableRow>
        <TableRow>
          <TableHead scope="row">Server</TableHead>
          <TableCell>
            <code>apps/api</code>
          </TableCell>
          <TableCell>Handles requests</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
});

export const Default = meta.story({});

/** Scroll the table horizontally when its columns need more room. */
export const Narrow = meta.story({
  decorators: [
    (Story) => (
      <div className="max-w-64">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    const region = canvas.getByRole("region", { name: "Scrollable table" });
    await expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
    await userEvent.tab();
    await expect(region).toHaveFocus();
  },
});

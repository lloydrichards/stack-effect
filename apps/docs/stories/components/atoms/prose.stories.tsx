import type { Meta, StoryObj } from "@storybook/react-vite";
import { proseComponents as Prose } from "~/components/prose-components";

const meta = {
  title: "atoms/Prose",
  id: "prose",
  component: Prose.table,
} satisfies Meta<typeof Prose.table>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NarrowReference: Story = {
  render: () => (
    <div className="max-w-xs">
      <Prose.h2>workspaceDependency</Prose.h2>
      <Prose.table>
        <thead>
          <Prose.tr>
            <Prose.th>Option</Prose.th>
            <Prose.th>Description</Prose.th>
          </Prose.tr>
        </thead>
        <tbody>
          <Prose.tr>
            <Prose.td>
              <Prose.code>--bind-target</Prose.code>
            </Prose.td>
            <Prose.td>
              Bind a module’s named dependency role to a target.
            </Prose.td>
          </Prose.tr>
        </tbody>
      </Prose.table>
    </div>
  ),
};

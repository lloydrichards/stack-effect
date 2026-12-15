import { proseComponents as Prose } from "~/components/prose-components";
import preview from "../../../.storybook/preview";

/** Combine headings, inline code and reference tables using the same elements as the MDX guides. */
const meta = preview.meta({
  title: "atoms/Prose",
  id: "prose",
  component: Prose.table,
  parameters: { controls: { disable: true } },
  render: () => (
    <>
      <Prose.h2>Target bindings</Prose.h2>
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
    </>
  ),
});

export const Default = meta.story({});

/** Keep the command flag and its explanation readable inside a narrow column. */
export const NarrowReference = meta.story({
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <Story />
      </div>
    ),
  ],
});

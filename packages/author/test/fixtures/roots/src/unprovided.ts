import * as Catalog from "@stack-effect/author";

export default Catalog.define(
  "unprovided",
  {},
  Catalog.target({
    kind: "workspace",
    title: "Workspace",
    description: "Copy the entry's label",
    contributions: [Catalog.copy("label.txt", "label.txt")],
  }),
);

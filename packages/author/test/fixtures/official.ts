import {
  type CatalogDocument,
  ModuleId,
  TargetKind,
} from "@repo/domain/Catalog";
import { external } from "@stack-effect/author/Official";

export const Server = external("official").target("server");

/** A minimal official document; its module ships a script it may keep. */
export const official: CatalogDocument = {
  formatVersion: 1,
  catalogId: "stack-effect-official",
  requiredCapabilities: ["syntax:stack-template"],
  targets: [
    {
      kind: TargetKind.make("server"),
      title: "Server",
      description: "An HTTP server",
      contributions: [],
    },
  ],
  modules: [
    {
      id: ModuleId.make("server-http"),
      title: "HTTP",
      description: "HTTP routing",
      supportedOn: [{ _tag: "kind", kind: TargetKind.make("server") }],
      dependencies: [],
      contributions: [],
      scripts: [
        {
          label: "Install",
          command: "bun install",
          phase: "finalize",
        },
      ],
    },
  ],
};

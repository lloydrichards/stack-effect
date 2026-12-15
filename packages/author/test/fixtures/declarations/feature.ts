import * as Catalog from "@stack-effect/author";
import { Context, Effect } from "effect";

export class Generator extends Context.Service<
  Generator,
  { readonly text: string }
>()("publisher/Generator") {}

export const guide = Catalog.module({
  id: "generated-guide",
  options: {
    title: "Generated guide",
    description: "Documentation",
    on: ["docs"],
    supportedRuntimes: Catalog.allRuntimes,
    contributions: [
      Catalog.file(
        "guide.md",
        Generator.use((g) => Effect.succeed(g.text)),
      ),
      Catalog.typescript("pages.ts", {
        from: "./guide",
        named: ["guidePage"],
      }).callArgument({
        target: "pages",
        call: "Array.of",
        argument: "guidePage",
      }),
      Catalog.jsxSlot("app.tsx", {
        slot: "navigation",
        from: "./GuideLink",
        name: "GuideLink",
      }),
    ],
  },
});

export const feature = Effect.gen(function* () {
  const docs = Catalog.target({
    kind: "docs",
    title: "Docs",
    description: "Manual",
    contributions: [
      Catalog.file(
        "index.md",
        Generator.use((g) => Effect.succeed(g.text)),
      ),
    ],
  });

  yield* docs;
  yield* Catalog.module("guide", {
    title: "Guide",
    description: "Documentation",
    on: [docs],
  });
});

export const entry = Catalog.define("manual", {}, feature).pipe(
  Effect.provide(Catalog.BuildRoot.layer("..")),
);

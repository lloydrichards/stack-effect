import * as Catalog from "@stack-effect/author";
import { Context, Effect } from "effect";

export class Generator extends Context.Service<
  Generator,
  { readonly text: string }
>()("publisher/Generator") {}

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

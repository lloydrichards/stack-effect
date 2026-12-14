import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { Docs, Foldkit, React } from "./targets";
import { Vite } from "./Vite";

const publishVite = Effect.gen(function* () {
  yield* React;
  yield* Foldkit;
  yield* Docs;
  yield* Vite;
});

export default Catalog.define("my-catalog", {}, publishVite).pipe(
  Effect.provide(Catalog.BuildRoot.layer("..")),
);

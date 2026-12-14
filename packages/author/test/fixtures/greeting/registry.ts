import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { Greeting } from "./src/greeting";
import { App, Workspace } from "./src/targets";

export default Catalog.define(
  "my-catalog",
  {},
  Effect.gen(function* () {
    yield* Workspace;
    yield* App;
    yield* Greeting;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer(".")));

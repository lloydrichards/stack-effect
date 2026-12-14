import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { Greeting } from "./src/greeting";
import { App, Workspace } from "./src/targets";

const template = Catalog.templates(new URL("./templates/", import.meta.url));

const examples = Catalog.defineModules(import.meta.url, [
  {
    id: "app-examples",
    title: "Examples",
    description: "Include an example greeting",
    supportedOn: [{ _tag: "kind", kind: "app" }],
    dependencies: [
      { _tag: "required-module", target: "self", moduleId: "app-greeting" },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/examples/hello.ts",
        contents: template("hello.ts"),
      },
    ],
  },
]);

export default Catalog.define(
  "my-catalog",
  {},
  Effect.gen(function* () {
    yield* Workspace;
    yield* App;
    yield* Greeting;
    yield* Catalog.include({ targets: [], modules: [examples] });
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer(".")));

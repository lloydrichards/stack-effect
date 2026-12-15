import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

const Workspace = Catalog.target({
  kind: "workspace",
  title: "Workspace",
  description: "The repository root",
  visibility: "internal",
  contributions: [
    Catalog.copy("templates/workspace/package.json", "package.json"),
  ],
});

const App = Catalog.target({
  kind: "app",
  title: "App",
  description: "A small application",
  defaultName: "demo",
  contributions: [
    Catalog.file(
      Catalog.targetPath("package.json"),
      `{
  "name": "${Catalog.packageName.toString()}",
  "private": true,
  "type": "module"
}
`,
    ),
  ],
});

const Greeting = Catalog.module("app-greeting", {
  title: "Greeting",
  description: "Prints a greeting",
  on: [App],
  contributions: [
    Catalog.copy(
      "templates/app-greeting/src/greeting.ts",
      Catalog.targetPath("src/greeting.ts"),
    ),
  ],
});

export const starter = Effect.gen(function* () {
  yield* Workspace;
  yield* App;
  yield* Greeting;
});

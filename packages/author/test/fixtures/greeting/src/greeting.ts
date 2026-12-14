import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { App, runtimes } from "./targets";

const command = {
  bun: "bun src/hello.ts",
  node: "node src/hello.ts",
  deno: "deno run src/hello.ts",
} as const;

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

export const Greeting = Catalog.module("app-greeting", {
  title: "Greeting",
  description: "Print a greeting and explain how to run it",
  on: [App],
  supportedRuntimes: runtimes,
  contributions: [
    Catalog.copy("templates/hello.ts", Catalog.targetPath("src/hello.ts")),
    Catalog.file(
      Catalog.targetPath("RUN.md"),
      Effect.fnUntraced(function* (ctx) {
        const template = yield* Catalog.readText("templates/RUN.md");

        return yield* ctx.config.byRuntime((runtime) =>
          template.replace("COMMAND", command[runtime]),
        );
      }),
    ),
    ...Catalog.when(Catalog.User.runtime.is("bun"), [
      Catalog.file(Catalog.targetPath("bunfig.toml"), "[run]\nbun = true\n"),
      pkg.script("dev", "bun --watch src/hello.ts"),
    ]),
  ],
});

import { Console, Effect, FileSystem, Path } from "effect";
import { build, reportError, runMain, Services } from "./platform.ts";

// Upload `dist` as is; consumers select <host>/registry/v1/catalog.json.
const output = new URL("../dist/registry/v1/catalog.json", import.meta.url);

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { json } = yield* build;
  const destination = yield* path.fromFileUrl(output);
  yield* fs.makeDirectory(path.dirname(destination), { recursive: true });
  yield* fs.writeFileString(destination, json);
  yield* Console.log(`Wrote ${path.relative(process.cwd(), destination)}`);
});

runMain(main.pipe(Effect.tapError(reportError), Effect.provide(Services)), {
  disableErrorReporting: true,
});

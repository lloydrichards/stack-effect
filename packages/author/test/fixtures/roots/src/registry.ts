import * as Catalog from "@stack-effect/author";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  type PlatformError,
} from "effect";

class ProjectLabel extends Context.Service<
  ProjectLabel,
  {
    root: string;
    readLabel: Effect.Effect<string, PlatformError.PlatformError>;
  }
>()("fixture/ProjectLabel") {}

const projectLabel = Layer.effect(
  ProjectLabel,
  Effect.gen(function* () {
    const root = yield* Catalog.BuildRoot;
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const entryDirectory = yield* Catalog.EntryDirectory;

    if (!path.isAbsolute(entryDirectory))
      return yield* Effect.fail("expected an absolute entry directory");

    const file = yield* fs.open(path.join(root, "label.txt"));

    const readLabel = Effect.gen(function* () {
      const buffer = new Uint8Array(32);
      const length = yield* file.read(buffer);

      return new TextDecoder().decode(buffer.subarray(0, length));
    });

    return { root, readLabel };
  }),
);

const entry = Catalog.define(
  "root-test",
  {},
  Catalog.target({
    kind: "workspace",
    title: "Workspace",
    description: "Workspace",
    contributions: [
      Catalog.copy("label.txt", "copied.txt"),
      Catalog.file(
        "generated.txt",
        Effect.fnUntraced(function* (ctx) {
          const { root, readLabel } = yield* ProjectLabel;
          const path = yield* Path.Path;

          if (!path.isAbsolute(ctx.root) || root !== ctx.root)
            return yield* Effect.fail("unexpected catalog root");

          return yield* readLabel;
        }),
      ),
    ],
  }),
).pipe(Effect.provide(projectLabel));

export default entry.pipe(Effect.provide(Catalog.BuildRoot.layer("..")));

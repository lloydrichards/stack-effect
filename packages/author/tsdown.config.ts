import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Schema, Struct } from "effect";
import { defineConfig } from "tsdown";
import manifest from "./package.json" with { type: "json" };

// Use the workspace exports as the source of truth for both JS and declarations.
const entries = Object.entries(manifest.exports).flatMap(([subpath, source]) =>
  source?.startsWith("./src/")
    ? [{ subpath, source, name: source.slice("./src/".length, -".ts".length) }]
    : [],
);

export default defineConfig({
  entry: Object.fromEntries(entries.map(({ name, source }) => [name, source])),
  outDir: "dist/dist",
  format: "esm",
  platform: "neutral",
  tsconfig: "../tsconfig.author-dts.json",
  dts: true,
  deps: {
    neverBundle: [/^effect(\/|$)/],
    alwaysBundle: [/^@repo\//],
  },
  onSuccess: () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const metadata = Struct.omit(manifest, ["scripts", "devDependencies"]);

        const publicEntries = Object.fromEntries(
          entries.map(({ subpath, name }) => [
            subpath,
            { types: `./dist/${name}.d.ts`, import: `./dist/${name}.js` },
          ]),
        );

        const published = {
          ...metadata,
          exports: { ...metadata.exports, ...publicEntries },
          types: "./dist/index.d.ts",
          publishConfig: { access: manifest.publishConfig.access },
        };

        const json = yield* Schema.encodeEffect(
          Schema.fromJsonString(Schema.Unknown, { space: 2 }),
        )(published);

        yield* fs.writeFileString("dist/package.json", json);
        yield* fs.copyFile("README.md", "dist/README.md");
        yield* fs.copyFile("LICENSE", "dist/LICENSE");
      }).pipe(Effect.provide(NodeServices.layer)),
    ),
});

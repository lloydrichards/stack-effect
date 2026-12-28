{{stack:#if runtime=bun}}import { BunServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeServices } from "@effect/platform-node";{{stack:/if}}
import { Effect, FileSystem, Layer, Path } from "effect";
import * as McpApp from "./McpApp";

/** Serves the page built by a connected UI package, such as `@repo/mcp-ui`. */
export const appView = (page: string) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const file = yield* path.fromFileUrl(
        new URL(import.meta.resolve(`${page}/mcp-app.html`)),
      );

      // Read on every request so `vite build --watch` changes show without a restart.
      return McpApp.resource({
        page,
        name: `${page} app`,
        description: `Interactive views from ${page}`,
        html: fs.readFileString(file).pipe(Effect.orDie),
      });
    }),
  ).pipe(Layer.provide({{stack:#if runtime=bun}}BunServices.layer{{stack:/if}}{{stack:#if runtime=node}}NodeServices.layer{{stack:/if}}));

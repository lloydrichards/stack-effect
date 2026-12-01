{{stack:#if runtime=bun}}import { BunServices } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeServices } from "@effect/platform-node";{{stack:/if}}
import { Effect, FileSystem, Layer, Path } from "effect";
import * as McpApp from "./McpApp";

const PAGE = "{{stack:dependencyPackage=server-mcp-app-view/view}}/mcp-app.html";

export const AppView = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const page = yield* path.fromFileUrl(new URL(import.meta.resolve(PAGE)));

    // Read on every request so `vite build --watch` changes show without a restart.
    return McpApp.resource({
      name: "Stack Effect app",
      description: "Interactive views for this server's app tools",
      html: fs.readFileString(page).pipe(Effect.orDie),
    });
  }),
).pipe(Layer.provide({{stack:#if runtime=bun}}BunServices.layer{{stack:/if}}{{stack:#if runtime=node}}NodeServices.layer{{stack:/if}}));

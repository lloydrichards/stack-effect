import * as Cloudflare from "@alchemy.run/cloudflare";
import { Platform } from "alchemy/Http";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { ApiRoutes } from "./src/Api";

// NOTE: Catalog composition appends Worker binding layers to this merge call.
const WorkerBindings = Layer.mergeAll(Layer.empty);

export default Cloudflare.Worker(
  "{{stack:packageName}}",
  { main: import.meta.url },
  Effect.gen(function* () {
    return {
      fetch: yield* HttpRouter.toHttpEffect(
        ApiRoutes.pipe(Layer.provide(Platform)),
      ),
    };
  }).pipe(Effect.provide(WorkerBindings)),
);

import * as Cloudflare from "@alchemy.run/cloudflare";
import { Platform } from "alchemy/Http";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { ApiRoutes } from "./src/Api";

// NOTE: Catalog composition appends Worker binding layers to this merge call.
const WorkerBindings = Layer.mergeAll(Layer.empty);

// NOTE: Catalog composition appends route layers to this merge call.
const WorkerRoutes = Layer.mergeAll(ApiRoutes);

export default Cloudflare.Worker(
  "{{stack:packageName}}",
  { main: import.meta.url },
  Effect.gen(function* () {
    return {
      fetch: yield* HttpRouter.toHttpEffect(
        WorkerRoutes.pipe(Layer.provide(Platform)),
      ),
    };
  }).pipe(
{{stack:#if effectOxlint}}    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy runs this Worker initializer. Route construction needs the layers contributed to WorkerBindings.
{{stack:/if}}    Effect.provide(WorkerBindings),
  ),
);

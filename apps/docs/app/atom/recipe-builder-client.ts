import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import { Layer } from "effect";
import { AtomRpc } from "effect/reactivity";
import { RpcClient } from "effect/rpc";
import { RecipeBuilderRpc } from "../workers/recipe-builder/domain";

export class RecipeBuilderClient extends AtomRpc.Service<RecipeBuilderClient>()(
  "docs/RecipeBuilderClient",
  {
    group: RecipeBuilderRpc,
    protocol: RpcClient.layerProtocolWorker({
      size: 1,
      concurrency: 2,
    }).pipe(
      Layer.provide(
        BrowserWorker.layer(
          () =>
            new Worker(
              new URL(
                "../workers/recipe-builder/recipe-builder.worker.ts",
                import.meta.url,
              ),
              {
                type: "module",
              },
            ),
        ),
      ),
    ),
  },
) {}

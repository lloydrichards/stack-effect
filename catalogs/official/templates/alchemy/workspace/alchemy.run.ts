import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect, Layer } from "effect";
{{stack:#if module=workspace-alchemy-cafe}}
import Website from "{{stack:dependencyPackage=workspace-alchemy-cafe/client-foldkit}}/alchemy";
import Worker from "{{stack:dependencyPackage=workspace-alchemy-cafe/cloudflare-worker}}/alchemy";

const Applications = Effect.gen(function* () {
  const api = yield* Worker;
  const web = yield* Website({ VITE_HTTP_API_URL: api.url.as<string>() });
  return { api: api.url, web: web.url };
});
{{stack:/if}}{{stack:#if noModule=workspace-alchemy-cafe}}
// Import target declarations and compose your resources here.
const Applications = Effect.all({});
{{stack:/if}}
export default Alchemy.Stack(
  "{{stack:projectName}}",
  {
    providers: Cloudflare.providers(),
    state: Layer.unwrap(
      Effect.gen(function* () {
        const { dev } = yield* Alchemy.AlchemyContext;
        return dev ? Alchemy.localState() : Cloudflare.state();
      }),
    ),
  },
  Applications,
);

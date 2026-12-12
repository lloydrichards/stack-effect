## Register a Worker

In `alchemy.run.ts`, import the Worker's `alchemy.ts` by its path relative to the workspace root. For example, a Worker in `apps/api` can be the only resource in the stack.

```ts
import Worker from "./apps/api/alchemy";

const Applications = Effect.gen(function* () {
  const api = yield* Worker;
  return { api: api.url };
});
```

If `Applications` already uses `Effect.gen`, add the Worker there and return `api.url` with the other outputs. Open `/hello` at the Worker URL that `infra:dev` prints. The starter returns `{"message":"Hello Effect!"}`.

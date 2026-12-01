---
"stack-effect": minor
---

Add a D1 Database module for Alchemy Workers. It declares a Worker-owned D1 database whose `migrations/*.sql` files Alchemy applies on `infra:dev` and `infra:deploy`, binds it to the Worker, and serves an example `GET /db/health` query through Effect's `SqlClient`:

```sh
stack-effect add --target cloudflare-worker/api:alchemy-worker-d1
```

Each Worker's database takes a logical id from its package name, so several Workers in one Stack keep separate databases.

Newly generated Workers merge their binding layers through a `WorkerBindings` call and their route layers through a `WorkerRoutes` call. A Worker generated before this release needs both in its `alchemy.ts` before the D1 module can compose into it. Declare the two merge calls, provide `WorkerBindings` to the Worker's init, and serve `WorkerRoutes` in place of `ApiRoutes`:

```ts
const WorkerBindings = Layer.mergeAll(Layer.empty);

const WorkerRoutes = Layer.mergeAll(ApiRoutes);

export default Cloudflare.Worker(
  "cloudflare-worker-api",
  { main: import.meta.url },
  Effect.gen(function* () {
    return {
      fetch: yield* HttpRouter.toHttpEffect(
        WorkerRoutes.pipe(Layer.provide(Platform)),
      ),
    };
  }).pipe(Effect.provide(WorkerBindings)),
);
```

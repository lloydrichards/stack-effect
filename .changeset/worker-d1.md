---
"stack-effect": minor
---

Add a D1 Database module for Alchemy Workers. It declares a Worker-owned D1 database whose `migrations/*.sql` files Alchemy applies on `infra:dev` and `infra:deploy`, binds it to the Worker, and serves an example `GET /db/health` query through Effect's `SqlClient`:

```sh
stack-effect add --target cloudflare-worker/api:alchemy-worker-d1
```

Newly generated Workers merge their route layers through a `WorkerRoutes` call. A Worker generated before this release needs that call, and the `WorkerBindings` call from Worker Tracing, before the D1 module can compose into it.

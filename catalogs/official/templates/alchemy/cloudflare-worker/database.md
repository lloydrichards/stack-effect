## Check a Worker D1 database

Each Worker owns its D1 database. If `Applications` in the root `alchemy.run.ts` is empty, import the Worker and replace the empty declaration. Adjust the import path below to match your Worker's directory.

```ts
import Worker from "./apps/edge/alchemy";

const Applications = Worker.pipe(Effect.map((worker) => ({ url: worker.url })));
```

If `Applications` already registers other resources, keep them and include this Worker in the same declaration.

From the workspace root, start Alchemy. It applies the SQL files in the Worker's `migrations/` directory in order.

```sh
{{stack:runCommand}} infra:dev
```

Open `/db/health` at the Worker URL that Alchemy prints. A successful response contains `"ok": true` and a `checkedAt` timestamp from the first migration. For each schema change, add the next numbered SQL file to the same Worker's `migrations/` directory.

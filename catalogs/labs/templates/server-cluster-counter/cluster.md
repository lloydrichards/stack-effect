## Increment a counter over HTTP

From the directory of the server with **Cluster Counter API**, run `{{stack:runCommand}} dev`. With a fresh server on the default port, send three requests.

```sh
curl -fsS -X POST http://localhost:9000/counters/a/increment
curl -fsS -X POST http://localhost:9000/counters/a/increment
curl -fsS -X POST http://localhost:9000/counters/b/increment
```

The counts are `1`, `2`, and `1`. Each ID has its own counter. The HTTP handler in `src/api/Counter.ts` calls the entity in `src/cluster/Counter.ts`, which keeps the count in memory until the entity idles out or the server restarts.

The runner in `src/cluster/Runner.ts` uses SQLite for coordination. Its default database is `.cache/cluster-counter.sqlite` under the server's working directory. Set `CLUSTER_DATABASE_FILE` to an absolute path to use the same file across launch directories. To keep counts after a restart, store them by ID in an application table.

To add a read endpoint, define a `Get` RPC in the domain package's `src/CounterRpc.ts`, implement it with `Ref.get` on the entity's count, and expose it through the domain HTTP contract and server route.

When adding the counter to an older project, preview the change from the project root with `stack-effect add --target server/api:server-cluster-counter --dry-run`. Replace `api` with your server name or leave it empty for an unnamed server.

Align the project's Effect packages with the catalog's Effect version. Set the `@effect/platform-node-shared` override to that version in the root `package.json`. For pnpm projects, set the same override in `pnpm-workspace.yaml`.{{stack:#if runtime=deno}}

For older Deno server scripts, add `--allow-ffi` before the entry point so the SQLite driver can load.{{stack:/if}}

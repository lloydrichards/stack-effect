# {{stack:packageName}}

Effect HTTP server using shared contracts from `@repo/domain`.

See the [project README]({{stack:projectRoot}}/README.md) for installation and workspace commands. Run from this directory:

```sh
{{stack:runCommand}} dev:watch
```

The server listens at `http://localhost:9000`.

## Configuration

Copy [.env.example](.env.example) to `.env` in this directory and edit the settings your modules use. The development commands load it at startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `9000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated browser origins allowed by CORS |

If you change the API address, update the web client's `VITE_SERVER_URL` too.

{{stack:#if module=server-http-api-todos}}Todo endpoints live under `/todos/`.
{{stack:/if}}{{stack:#if module=server-http-rpc-todos}}Todo RPC handlers run on the shared HTTP RPC route.
{{stack:/if}}{{stack:#if module=server-todo-persistence}}The server stores Todos in `{{stack:dependencyPackage=server-todo-persistence/database}}` and applies pending migrations at startup. See the README in that package for storage setup.
{{stack:/if}}
## Edit the server

`src/index.ts` composes routers and service layers. Shared schemas and contracts live in `packages/domain` at the project root.

Run `{{stack:runCommand}} build` to build the server or `{{stack:runCommand}} type-check` to check TypeScript.

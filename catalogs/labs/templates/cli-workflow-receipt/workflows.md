## Run and resume a receipt from the CLI

From the receipt CLI directory, run a receipt with the in-memory store.

```sh
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow memory-demo
```

The command prints `Recorded memory-demo`, waits five seconds, then prints `Confirmed memory-demo`. The in-memory store lasts for this process.

To replay a receipt across processes, use a fresh SQLite file. Run these commands in order in the same shell.

```sh
export RECEIPT_CLI_DATABASE_FILE="$(mktemp -d)/workflow.sqlite"
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow durable-demo --mode suspend
sleep 6
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow durable-demo --mode resume
```

The first process prints `Recorded durable-demo` and `Suspended durable-demo`, then exits. The second prints `Confirmed durable-demo`. Run the resume command again with the same file and ID to read the stored result. The workflow reuses the completed `RecordReceipt` activity.

The CLI defaults to `.cache/receipt-cli.sqlite` under its working directory. It also accepts `DATABASE_FILE` when `RECEIPT_CLI_DATABASE_FILE` is unset. For retryable write failures, the workflow schedules retries after two and four seconds. SQLite retains those waits across restarts.

{{stack:#if runtime=deno}}### Add the workflow to an existing Deno CLI

If `stack-effect add --yes` skips the CLI's `package.json`, merge these entries into the existing manifest.

1. Add `@repo/db`, `@repo/domain`, and `@repo/workflow` to `dependencies` with the range `workspace:*`.
2. Add `"workflow:run": "deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write --allow-ffi src/index.ts"` to `scripts`. For a compiled CLI, add `--allow-ffi` before the entry point in your `deno compile` command.
3. Run `deno install` from the workspace root.

To use the compiled CLI, run `deno task build` from the CLI directory. Use the binary named in the build script in place of `deno task workflow:run`. Keep the same absolute `RECEIPT_CLI_DATABASE_FILE` for each run.{{stack:/if}}

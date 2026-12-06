# Run and resume a receipt workflow

Run the commands from this CLI directory. The default mode uses the in-memory Workflow engine with a fake receipt store.

```bash
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow memory-demo
```

It prints `Recorded memory-demo`, waits five seconds, then prints `Confirmed memory-demo`.

## Resume in a new process

Use a fresh SQLite file. Keep the same file and receipt ID for both commands.

```bash
export RECEIPT_CLI_DATABASE_FILE="$(mktemp -d)/workflow.sqlite"
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow durable-demo --mode suspend
# Recorded durable-demo
# Suspended durable-demo

sleep 6
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno task workflow:run{{stack:/if}} workflow durable-demo --mode resume
# Confirmed durable-demo
```

The first command exits after polling a persisted `Suspended` result. The wait becomes due while the CLI is stopped. The second command starts a new local runner and joins the same execution. It prints the confirmation without running `RecordReceipt` again. Run `resume` a second time to read the stored result.

The CLI defaults to `.cache/receipt-cli.sqlite` relative to its working directory. `DATABASE_FILE` is a fallback for existing scripts when `RECEIPT_CLI_DATABASE_FILE` is unset.

{{stack:#if runtime=deno}}To use the compiled Deno CLI, run `deno task build` and substitute `./dist/{{stack:packageName}}` for `deno task workflow:run`. Keep using an absolute `RECEIPT_CLI_DATABASE_FILE` in durable mode.

### Add the workflow to an existing Deno CLI

If Stack Effect reports a manifest conflict, skip the override. Override replaces the entire `package.json`. The `--yes` option skips conflicted files.

1. In this CLI's `package.json`, add `@repo/db`, `@repo/domain`, and `@repo/workflow` with the range `workspace:*` to the existing `dependencies`.
2. Add `"workflow:run": "deno run --allow-env --allow-net --allow-read --allow-write --allow-ffi src/index.ts"` to the existing `scripts`. For a compiled CLI, add `--allow-ffi` before the entry point in the existing `deno compile` command.
3. Resolve any other conflicts reported by `stack-effect add`. Run `deno install` from the workspace root before trying the commands above.

{{stack:/if}}## Follow the wiring

- The workflow package defines a typed payload and result. The receipt ID is the idempotency key. The workflow records a receipt through the injected `Receipts` service, then waits before returning the ID. `inMemoryThreshold: 0` makes the five-second wait use the durable clock path with the Cluster engine.
- `src/workflows/ReceiptRuntime.ts` supplies the fake store for the memory engine. For restart, it uses `ClusterWorkflowEngine` with a local `SingleRunner`, SQLite message storage, and the Web Crypto Digest layer. Each CLI process starts its own runner, so run the commands in sequence.
- SQLite also holds the example's receipt table. The insert uses a primary key and `ON CONFLICT DO NOTHING` so a second attempt for the same ID leaves the receipt unchanged. The workflow engine separately persists completed activity results for replay.
- For a retryable write failure, `RecordReceipt` retries after two seconds, then after four seconds if needed. With the Cluster engine, both waits survive a process restart.

See [Effect's Cluster Workflow walkthrough](https://effect.website/blog/module-of-the-week/cluster-workflow) for more on durable activities and clocks.

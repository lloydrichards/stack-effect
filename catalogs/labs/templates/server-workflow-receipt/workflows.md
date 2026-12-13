## Submit a receipt through the API

For SQLite, the server stores receipts and workflow state in `data/receipt-workflow.sqlite` under the workspace root. Set `WORKFLOW_DATABASE_FILE` to an absolute writable path to choose a different file. For Postgres, start the database. Set `DATABASE_URL` in the server environment if you use a different connection string. See the [database guide](database.md) for provider setup.

Run `{{stack:runCommand}} dev` from the receipt server directory. From another terminal, submit a receipt to the default API address.

```sh
curl -i -H 'Content-Type: application/json' \
  -d '{"receiptId":"http-demo"}' http://localhost:9000/receipts
```

Copy the `executionId` from the HTTP 202 response. Replace `EXECUTION_ID` below with that value.

```sh
curl http://localhost:9000/receipts/EXECUTION_ID
```

For a fresh ID, the workflow records the receipt and waits five seconds. Repeat the status request until it returns `{"_tag":"Confirmed","receiptId":"http-demo"}`. An unknown execution ID also returns `Pending`. Use the execution ID from the submission response.

To check recovery, submit a fresh receipt and restart the server while it is pending. Keep the same database and poll the original execution ID. Submitting the same receipt ID again rejoins the stored execution.

Receipt outcome metrics and logs are best effort. If the process exits after emitting a confirmation or failure and before saving the activity result, a restart can emit the same outcome again. Use the workflow's stored status to check whether a receipt completed.

{{stack:#if runtime=deno}}### Run a compiled Deno server with SQLite

Set `WORKFLOW_DATABASE_FILE` to an absolute writable path outside the executable before you start it.

### Add receipts to an existing Deno server

If `stack-effect add --yes` skips a conflicting manifest, merge its missing entries into the existing file.

1. Add `@repo/db` and `@repo/workflow` to the server's `dependencies` with the range `workspace:*`.
2. For SQLite, add `--allow-ffi` before the entry point in your `dev`, `dev:watch`, and `deno compile` commands. If a `deno.json` or `deno.jsonc` defines a task, update it there.
3. If Stack Effect skipped the domain package manifest, add `"./Receipt": "./src/Receipt.ts"` and `"./ReceiptApi": "./src/ReceiptApi.ts"` to its `exports`.
4. Run `deno install` from the workspace root.{{stack:/if}}

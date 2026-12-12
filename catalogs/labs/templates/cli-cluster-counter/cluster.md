## Increment a counter from the CLI

Start the counter API. From the directory of the CLI with **Cluster Counter Command**, run the command twice with the same ID.

```sh
{{stack:#if runtime=bun}}bun src/index.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx src/index.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-net src/index.ts{{stack:/if}} counter example
```

With a new ID, the CLI prints `example: 1` and then `example: 2`. Set `COUNTER_SERVER_URL` when the API uses a URL other than `http://localhost:9000`.

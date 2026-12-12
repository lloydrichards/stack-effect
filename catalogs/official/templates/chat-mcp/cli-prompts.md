## Select a prompt in the CLI

From the CLI directory, use the installed `ask` or `chat` command to discover the remote prompts. For example, this command lists prompts with `ask`.

```sh
{{stack:#if runtime=bun}}bun run{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-net --allow-read --allow-write{{stack:/if}} src/index.ts ask --list-prompts
```

Use the name and argument keys that discovery returns. For a prompt named `hello` that takes `name`, replace `--list-prompts` with `--prompt hello --prompt-arg name=Ada`. With `chat`, use the same flags to start a conversation with the rendered messages. If the CLI has only the chat driver, add the Ask Command or Chat Command module to that CLI first.

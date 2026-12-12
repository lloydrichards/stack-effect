# Testing

When adding a package’s first tests, add `"test": "vitest run{{stack:#if runtime=deno}} --pool=threads{{stack:/if}}"` to its `package.json` scripts. Run `{{stack:runCommand}} test` from that package.

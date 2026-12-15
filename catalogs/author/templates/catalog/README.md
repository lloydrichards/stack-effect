# {{stack:packageName}}

A standalone [Stack Effect](https://stack-effect.lloydrichards.dev) catalog. The
TypeScript definitions in `catalog/` and the files in `templates/` build a v1
JSON document that any static host can serve.

- `{{stack:packageManager}} run validate` runs every build check and reports each
  issue where it happened.
- `{{stack:packageManager}} run preview <spec>` shows the files a consumer would get,
  without writing them.
- `{{stack:packageManager}} run build` writes `dist/registry/v1/catalog.json`.

## How the catalog fits together

- `catalog/index.ts` exports the catalog built with `Catalog.define`. The build
  root is this package directory, one level above the entry.
- `catalog/starter.ts` declares the workspace, an app, and a Greeting module.
  `on: [App]` makes Greeting available to apps. The `starter` program registers
  each declaration with `yield*`.
- `templates/` holds the files that `Catalog.copy` reads. The build embeds each
  file byte for byte, so the workspace formatter and linter skip this directory.

To add a module, declare it alongside `Greeting` and yield it in `starter`.
For a larger feature, put its declarations and registration program in a new
file. Import the program in `catalog/index.ts` and add it after `starter`, as in
`Tuple.make(starter, notifications)`. Each program can use its own services.
Provide those services alongside `Catalog.BuildRoot` at the entry point.

## Change a template

1. Edit `templates/app-greeting/src/greeting.ts`.
2. Run `{{stack:packageManager}} run preview app/:app-greeting`. The preview builds the
   catalog, serves it on a loopback port, and runs
   `stack-effect create --dry-run --show-files` against it. The new text appears
   under `apps/app-demo/src/greeting.ts`.
3. Run `{{stack:packageManager}} run build`. The document now embeds the new text.

## Read a validation error

Try changing `on: [App]` to `on: ["ap"]` in `catalog/starter.ts`. Run
`{{stack:packageManager}} run validate`. It exits with code 1 and reports the location of the
declaration in `catalog/starter.ts`.

```text
Module app-greeting references unpublished Target ap
```

Restore `on: [App]` and run validation again. If you mistype a template
path, the error also names the file the build tried to read.

## Paths and package names

`Catalog.targetPath("src/greeting.ts")` puts the file inside the selected app.
`Catalog.packageName` supplies that app’s package name. Try
`{{stack:packageManager}} run preview app/web:app-greeting` to see how both change when you
name the app `web`.

See the [catalog build contract](https://stack-effect.lloydrichards.dev/author/build-contract)
for the authoring API.

## Publish

Run `{{stack:packageManager}} run build` to write the catalog to disk. You can also run
`stack-effect catalog build catalog/index.ts` with the local CLI to print the
same JSON to standard output.

Upload `dist/` to a static host that serves `application/json`. This catalog
supplies its own `workspace` target, so consumers select it on its own.

```sh
stack-effect create my-app --catalog mine=https://example.com/registry/v1/catalog.json --target app/:app-greeting
```

## Extend the official catalog

1. Remove the `Workspace` declaration and its `yield*` from `catalog/starter.ts`.
2. Follow [References to Official](https://stack-effect.lloydrichards.dev/author/modules#references-to-official)
   to supply the `official` option to `Catalog.define`. Set `requires: ["official"]`
   if your declarations use only local targets and modules.
3. Add `"--catalog=official"` before the custom catalog argument in
   `scripts/preview.ts`. Consumers also select both catalogs with
   `--catalog official --catalog mine=<url>`.

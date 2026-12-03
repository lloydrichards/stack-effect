# anti-slop upstream

The runtime plugin files come from [dmmulroy/anti-slop at `63dbb09`](https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183).
The entry points are `index.ts` and `effect/index.ts`.
The copy includes both MIT licenses and the provenance of the bundled Stylistic rule.

The TypeScript source is unchanged. This copy omits upstream tests and adds a local `package.json` to tell Node to load the TypeScript files as ES modules. Rule selection lives in the root anti-slop config.

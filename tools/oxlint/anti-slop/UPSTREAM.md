# anti-slop upstream

The runtime plugin files come from [dmmulroy/anti-slop at `63dbb09`](https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183).
The entry points are `index.ts` and `effect/index.ts`.
The copy includes both MIT licenses and the provenance of the bundled Stylistic rule.

This copy omits upstream tests and adds a local `package.json` to tell Node to load the TypeScript files as ES modules. Rule registration in the shared lint configuration lives in [`../anti-slop.json`](../anti-slop.json). The repository and generated-catalog configs both extend it.

The service-constructor import rule adds a local `protectedModules` option. Each entry pairs a repository-relative implementation module with its Layer owner. The option checks relative imports, re-exports, and string-literal dynamic imports by path. The upstream name-based heuristic still applies when the option is absent.

The local [`throw-in-effect-gen` rule](effect/rules/throw-in-effect-gen.ts) draws on the [community Effect plugin](https://github.com/mpsuesser/oxlint-plugin-effect/blob/3d2203ac73295da5a6242ec7c85c51856e87e861/src/rules/throw-in-effect-gen.ts). It resolves Effect imports and checks the nearest function body when it is passed inline, including the literal-name form of `Effect.fn`. Callbacks passed to `Effect.try` and `Effect.tryPromise` keep their own exception boundaries.

The local [`require-named-effect-fn` rule](effect/rules/require-named-effect-fn.ts) uses the same import resolution. It reports inline bodies, locally declared functions, inline `{ self }` options, and blank names supplied to `Effect.fn`.

The local [`no-inline-schema-type-in-exports` rule](effect/rules/no-inline-schema-type-in-exports.ts) checks `typeof X.Type` in directly exported signatures when the local value comes directly from the Effect Schema module. Same-name type aliases are the intended declaration form.

The [retry rule](effect/rules/no-unbounded-retry.ts) and the static binding helpers come from [effect-atproto at b1cc3bb2](https://github.com/lloydrichards/effect-atproto/tree/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/oxlint/anti-slop). The rule adapts [cevr/effect-oxlint](https://github.com/cevr/effect-oxlint) 0.32.4 under its [MIT license](vendor/effect-oxlint/LICENSE). This port also checks `HttpClient.retry`, skips forward references when resolving constants and keeps only the helpers used here. The syntax helpers in `effect-modules.ts` originate in the K-Mistele revision below.

The [transaction rule](effect/rules/no-network-in-transaction.ts) adapts [effect-atproto at b1cc3bb2](https://github.com/lloydrichards/effect-atproto/blob/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/oxlint/anti-slop/effect/rules/no-network-in-transaction.ts). It uses the Effect SQL and HTTP bindings and omits the AT Protocol SDK checks. The syntax helpers come from the same revision.

The [detached fiber check](effect/rules/no-detached-fiber.ts) comes from [effect-atproto’s resource lifetime rules](https://github.com/lloydrichards/effect-atproto/blob/b1cc3bb2f143dcc7d140d175e370dbf83369b971/tools/oxlint/anti-slop/effect/rules/resource-lifetime.ts). The port uses the shared binding helpers above and omits the separate buffer capacity policy.

The [no-test-code-in-src rule](effect/rules/no-test-code-in-src.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/no-test-code-in-src.ts), originally from [K-Mistele/anti-slop at 82550e3](https://github.com/K-Mistele/anti-slop/tree/82550e3682368fc31b4490c3891f6c6c8e07436c/src) under the [MIT license](LICENSE). Uses source imports instead of export names, checks src/ and app/, and leaves filename checks to the layout plugin.

The [no-static-effect-service-forwarders rule](effect/rules/no-static-effect-service-forwarders.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/no-static-effect-service-forwarders.ts), originally from [K-Mistele/anti-slop at 82550e3](https://github.com/K-Mistele/anti-slop/tree/82550e3682368fc31b4490c3891f6c6c8e07436c/src) under the [MIT license](LICENSE). Uses lexical bindings for Context.Service, service references and parameter identity. Checks direct .use, Effect chains and single-purpose generators.

The [prefer-yield-service rule](effect/rules/prefer-yield-service.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/prefer-yield-service.ts), originally from [K-Mistele/anti-slop at 82550e3](https://github.com/K-Mistele/anti-slop/tree/82550e3682368fc31b4490c3891f6c6c8e07436c/src) under the [MIT license](LICENSE). Follows immutable aliases and direct yields. Covers Effect and Stream provision and Layer.succeedContext. Effect 4.2.2 Layer.provide accepts Layers, and setContext deliberately replaces the runtime context.

The [`no-redacted-telemetry` rule](effect/rules/no-redacted-telemetry.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/no-redacted-telemetry.ts) under the [MIT license](LICENSE). The local version follows constant fields, adjacent pipeline steps and nested payloads, honoring later overrides in object spreads. It uses the shared static-options helper to resolve immutable object fields.

The [`no-redacted-output` rule](effect/rules/no-redacted-output.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/no-redacted-telemetry.ts) under the [MIT license](LICENSE). This version checks Effect failures and HTTP response payloads separately from telemetry. It omits XRPC and does not inspect response options such as authentication cookies.

The [`no-ordie-in-service-construction` rule](effect/rules/no-ordie-in-service-construction.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/no-ordie-in-service-construction.ts) under the [MIT license](LICENSE). The local implementation resolves Effect 4.2 imports and aliases, recognizes curried and piped layer constructors and preserves deferred service operations.

The [`no-unbounded-buffer` rule](effect/rules/no-unbounded-buffer.ts) adapts [effect-atproto at 2d165106](https://github.com/lloydrichards/effect-atproto/blob/2d1651068f7eef9f00d7a7e65ff3e6a6537ce389/tools/oxlint/anti-slop/effect/rules/resource-lifetime.ts) under the [MIT license](LICENSE). The port checks literal and statically resolved capacities, replay limits and callback defaults, and skips uncertain writes.

## Incremental enforcement

The mode wrappers in `modes/` and `shared/{error-message,report-location}.ts` come from [effect-atproto at 2e5a380e](https://github.com/lloydrichards/effect-atproto/tree/2e5a380ea212e9e8cc239250e990ca756aa16e9a/tools/oxlint/anti-slop), adapted from [K-Mistele/anti-slop at 82550e3](https://github.com/K-Mistele/anti-slop/tree/82550e3682368fc31b4490c3891f6c6c8e07436c/src) under the same MIT license. Both plugins retain full diagnostic spans. The audit and fixture runner adapt effect-atproto's workflow to Stack Effect's JSON profiles.

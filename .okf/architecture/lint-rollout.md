---
type: decision
sources:
  - resource: ../../.oxlintrc.json
  - resource: ../../.oxlintrc.anti-slop.json
  - resource: ../../tools/oxlint/check-anti-slop.mjs
  - resource: ../../tools/oxlint/anti-slop-baseline.json
  - resource: ../../.agents/TASTE.md
  - resource: https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183
  - resource: https://github.com/foldkit/foldkit/blob/@foldkit/oxlint-plugin@0.15.1/packages/oxlint-plugin-foldkit/src/rules/keyed-required-for-mapped-rows.ts
  - resource: https://github.com/foldkit/foldkit/blob/@foldkit/oxlint-plugin@0.15.1/packages/oxlint-plugin-foldkit/src/rules/no-impure-call-at-decision-time.ts
---

# Anti-slop lint rollout

`bun lint` runs the existing Oxlint checks and the anti-slop check before Fallow. Both the CLI and docs CI workflows run it. Use `bun run lint:anti-slop` to run the anti-slop check on its own.

## Rule scope

| Where | Rules and rationale |
| --- | --- |
| Repository code, including React components, Storybook, and tests | Reject chained assertions, broad `object` inputs, aliases for `unknown`, known-value widening, widening before asserting, and unnecessary reflection. Type assertions need a nearby `SAFETY` comment that states the invariant. Array and reducer rules flag supported eager passes and repeated accumulator copies. Use `Set.has` for collections used only for membership checks. Use tagged error handlers when handling a specific error or reason inside Effect code. |
| Docs app and Storybook | Enforce hook call order and dependencies with `react/rules-of-hooks` and `react/exhaustive-deps`. Memoize objects passed as React context values. Define components at module scope so children can retain state across parent renders. Use stable keys from the data in JSX lists and explicit types on native buttons. Document positional keys for read-only text fragments that can repeat. Compute derived values during render. Keep hook checks in these paths because Effect service methods such as `CatalogCache.use` can look like React hooks. |
| Recipe Builder and Catalog Explorer component directories | Keep shared hooks and helpers outside component files so Vite can apply Fast Refresh. Component files can export primitive constants. |
| TypeScript source and tests | Reject explicit `any`. Use precise types for known contracts and decode untrusted inputs at the boundary. Use `import type` when every imported name is used only in types, inline `type` in mixed imports, and a bare import for intentional runtime side effects. `import()` type annotations are allowed. |
| Type-checked TypeScript | Standard Oxlint rejects floating promises, promises in conditions or spreads, and promise-returning callbacks where the caller expects `void`. Handle rejections in the event handler when React ignores its return value. Await asynchronous Storybook assertions or return them from a callback such as `waitFor`. The profile requires exhaustive switches over unions and rejects redundant or narrowing type assertions. Use a guard or schema decoder to narrow values. |
| Type-checked string formatting | Format plain objects explicitly before converting them to strings or joining them in arrays. Format arrays explicitly before using them in template strings. Interpolation accepts `never` so a failed schema guard can still show the rejected value in an error message. |
| Type-checked property access | Use optional chaining for repeated nullish guards. Keep explicit checks when a falsy value such as zero or an empty string changes the outcome. |
| TypeScript fallbacks | Use `??` when a default applies only to `null` or `undefined`. Keep combined boolean conditions. A blank tool choice clears the selection, and blank target names fall back to display labels. |
| Type-checked array sorting | Pass a comparator to `sort` and `toSorted`. Bare string sorts are allowed outside package source, CLI source, and Recipe Builder's workers and atom state. Use `Order.String` for explicit, locale-independent string ordering. |
| Package and CLI source, plus Recipe Builder's workers and atom state | Treat misused spreads as errors. Use the class constructor and pass its fields explicitly when rebuilding an instance. In other paths, Oxlint reports misused spreads as warnings. |
| TypeScript throws | Throw `Error` objects. Caught values can be rethrown unchanged. Document framework-specific exceptions at the throw, such as the Builder route's HTTP response. |
| Promise rejections | Reject promises with an `Error`. Type rejection callbacks in `.catch` and `.then` with `cause: unknown`. Narrow the value before reading its properties. Inside Effect, keep the original cause in the typed error channel. |
| Asynchronous values | Await promises or other thenables. Yield an Effect inside a generator or run it at a Promise boundary with `Effect.runPromise`. Promise combinators can mix already available values with pending promises. |
| Type-checked Effect code | Standard Oxlint rejects assertions that narrow the error or requirements channel of an Effect, Stream, or Layer. Derive schema aliases from `typeof X.Type` or `typeof X.Encoded`. Use the named aliases in signatures. Use a typed Schema decoder when the input already matches the schema's encoded type. Use `decodeUnknown` variants for inputs whose type must be checked at the boundary. |
| Effect error and requirements channels | Keep errors and service requirements typed. When wrapping a generic Effect function, preserve the generic function signature. |
| Effect success values | Use `Effect.succeedSome` and `Effect.succeedNone` for an Effect that succeeds with an `Option`. Use `Effect.undefined` for an Effect that succeeds with `undefined`. |
| Effect defect conversion | Apply `Effect.orDie` once to the generator when every yielded operation uses the same defect policy. |
| Effect failures | Use tagged errors in `Effect.fail` and in `Effect.try` or `Effect.tryPromise` catch callbacks. When mapping an exception, carry it as the tagged error's cause. |
| Effect generators | Use the yielded Effect directly when a generator only forwards its result. |
| Effect Layer composition | Provide independent Layers together in one `Effect.provide` call. Use `Layer.provide` or `Layer.provideMerge` to express dependencies between Layers. |
| Schemas inside Effect generators | Yield Effect-based schema encoders and decoders so validation failures go through the typed error channel. |
| Numeric schemas | Use `Schema.Finite` for numeric fields that require finite values. Document any field that intentionally accepts non-finite values at its lint exception. |
| Tagged schemas | Use `Schema.TaggedStruct` to declare a struct with a literal `_tag`. Its constructor fills in the tag and its decoder checks the input tag. |
| Schema class instances | Use the class constructor to create instances. A test that passes malformed structural data to a boundary can document a line-level exception. |
| Tests | Reject Vitest and Jest module mocks, including mocks imported through `@effect/vitest`. The CLI's reset and Finalize preparation tests document line-level exceptions for replacing services constructed inside commands. Type `vi.fn` mocks with the function signature they stand in for. Await `expect.poll` assertions or explicitly return them from a helper and await the helper. Give cases with different expected outcomes their own tests so each expectation runs. |
| Effect packages, CLI source, and Recipe Builder's workers and atom state | Use Effect matching. The runtime `typeof` rule allows explicit type guards. React components and Storybook can still narrow ordinary JavaScript unions and map UI status to labels. |
| Recipe Builder and Catalog Explorer components and Explorer route | Use schema guards or Effect matching for tagged domain values. UI status labels can still use ternaries. |
| Domain and scaffold source | Use Effect constructors for tagged values. Catalog declarations and test fixtures can still construct literal tagged data for authoring and decoding. |
| Domain and Scaffold public modules | Use a named type for a local schema in directly exported signatures. Define the alias with `type X = typeof X.Type` and use `X` at the export. |
| Scaffold source | Standard Oxlint rejects redundant conditions while allowing intentional literal loops such as `while (true)`. It rejects directly yielding a bare nested `Effect.gen`. The anti-slop `throw-in-effect-gen` rule keeps direct failures in inline Effect bodies in the typed error channel. Use `Effect.try` or `Effect.tryPromise` for exceptions from external code. Give `Effect.fn` a span name and use `Effect.fnUntraced` for steps that need no span. |
| Generated templates, template fixtures, and vendored plugin source | Excluded from the anti-slop check. |

In generated Foldkit views, use `h.keyed` with a stable model ID for rows that represent individual records. Run Foldkit's `keyed-required-for-mapped-rows` against generated source to check callbacks that use an item's `id`.

Use Foldkit's `no-impure-call-at-decision-time` for focused audits of generated views and updates. It checks selected time and randomness globals outside recognized deferred callbacks. Use Effect's `Clock`, `Random`, or `SecureRandom` in the command or lifecycle callback that needs the value. Generated Effect lint already warns on common native time and randomness calls.

The `require-readable-spacing` rule enforces blank lines between syntax groups and preserves runs of single-line bindings. Oxlint can apply its whitespace fixes and Oxfmt preserves them.

The conditional empty-object spread rule prefers explicit construction. When omission is part of the contract and a spread keeps a record readable, explain the omitted key at the suppression. The dictionary rule requires typed values in open dictionaries. When examining existing configuration, describe the fields the operation owns and validate their contents where they are used. Use typed parameters and returns after decoding. Keep `unknown` at a decoding boundary, foreign callback, or fixture for untrusted input, with a local exception that explains why the value is still untyped.

Name locally owned symbols for the value or operation they represent. The naming rule rejects `shape` in those names and permits access to existing properties such as `schema.shape`.

The service-constructor import rule protects the configured implementation modules by path. Only each owning Layer module can import or re-export its implementation directly. Callers use the service or Layer from its owner, and ordinary factory names remain available for pure helpers.

## Fix existing findings

Run the raw profile on the workspace you are cleaning up. It reports existing and new findings.

```sh
bunx oxlint -c .oxlintrc.anti-slop.json packages/scaffold/src
```

Fix the findings and run `bun run lint:anti-slop --prune`. Commit the reduced baseline with the fixes. Prune removes entries that no longer match and fails if the changes introduce new findings.

The baseline tracks each finding by file, rule, diagnostic text, and reported source lines. A line-number shift alone keeps the match. If you edit the reported line or move it to another file, resolve the finding there. Additional occurrences also fail the check.

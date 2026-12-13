# Effect guidance

Read this guide before changing Effect code. Work from the version used by the app or package you are editing and check how nearby code uses the same APIs.

## Match the installed release

Use the exact `effect` version resolved for the app or package you are changing. Check its `package.json` for an exact pin or its lockfile for the resolved version. For a dependency upgrade, use the target version.

If `/.references/` is missing from the root `.gitignore`, add that line before cloning.

From the workspace root, replace `<version>` below with the exact Effect version.

```sh
tag='effect@<version>'
upstream=https://github.com/Effect-TS/effect.git
if [ -d .references/effect/.git ]; then
  git -C .references/effect fetch --depth 1 "$upstream" tag "$tag" &&
    git -C .references/effect switch --detach "$tag"
else
  git clone --depth 1 --branch "$tag" "$upstream" .references/effect
fi
```

To check the release you are reading, run `git -C .references/effect describe --tags --exact-match --match 'effect@*' HEAD`.

## Find APIs and examples

Start with `.references/effect/LLMS.md`. Follow its examples into `ai-docs/src/` and consult the implementation and tests under `packages/` in that checkout. For offline work without a checkout, use the installed Effect package's `AGENTS.md` and source. Import Effect from your project's dependencies.

| If you are changing                   | Start here in the checkout                                     |
| ------------------------------------- | -------------------------------------------------------------- |
| Effects, services, Layers, or schemas | `ai-docs/src/01_effect/`                                       |
| Effect tests                          | `ai-docs/src/09_testing/`                                      |
| HTTP clients or servers               | `ai-docs/src/50_http-client/` or `ai-docs/src/51_http-server/` |
| Effect UI                             | `ai-docs/src/90_ui/`                                           |

For project-specific setup and deployment, follow the relevant app README and the [project guides](../README.md).

## Write and check the change

- Use `Effect.gen` for inline workflows. Use `Effect.fn` when a reusable function benefits from a trace span, or `Effect.fnUntraced` when it does not.
- Use `Schema` to decode external data at the boundary. Model expected failures in Effect's error channel and use the appropriate Effect service for I/O.
- Use `Layer` to wire service dependencies at the entry point. Keep required services in the Effect type so callers can see what they must provide.
- Run the workspace check from the root and fix Effect diagnostics alongside TypeScript and lint errors. Explain any scoped exception where it applies.

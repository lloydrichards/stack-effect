---
type: Guide
title: Add a catalog target
description: Register a target kind and validate its generated paths and base contributions.
status: stable
sources:
  - id: source-1
    resource: ../../packages/domain/src/Catalog.ts
  - id: source-2
    resource: ../../catalogs/official/src/targetRegistry.ts
  - id: entry
    resource: ../../catalogs/official/src/index.ts
  - id: source-3
    resource: ../../apps/cli/src/authoring.ts
generated: { by: codex, at: "2026-12-15T17:03:57+01:00" }
---

# Add a catalog target

Start with the [catalog authoring workflow](catalog-authoring.md "validates generated output") and prototype the generated files. A target represents an architectural destination, such as a worker application; runtime and tool choices belong in configuration or modules.

## Register the definition

Declare the target in `catalogs/official/src/targetRegistry.ts` and keep its file bodies in `catalogs/official/templates/<kind>/`. `TargetKind` accepts custom strings.

```typescript
import * as Catalog from "@stack-effect/author";

export const Worker = Catalog.target({
  kind: "worker",
  title: "Worker",
  description: "A background worker",
  defaultName: "jobs",
  requiredModules: [],
  contributions: [
    Catalog.copy("templates/worker/src/index.ts", Catalog.targetPath("src/index.ts")),
  ],
});
```

Register `yield* Targets.Worker` alongside the other targets in `catalogs/official/src/index.ts`. Add the package manifest, scripts, dependencies, and TypeScript configuration needed by the validated prototype. Check existing targets for modules you can reuse.

`requiredModules` lists modules that Blueprint must attach whenever the target is selected. Each module must exist and support the target. `defaultName` supplies a name when a recipe omits it or when a dependency creates an implicit target. See [catalog definitions](../domain/catalog-definitions.md "defines kind and title") for the distinction between `kind` and `title`.

## Respect identity-derived paths

| Identity | Path |
| --- | --- |
| workspace/root | `.` |
| package/domain | `packages/domain` |
| server/api | `apps/server-api` |
| worker/jobs | `apps/worker-jobs` |
| worker with an empty name | `apps/worker` |

Names are trimmed and converted to kebab case. A TargetKey identifies the kind and canonical name. Plan reuses an existing package directory by its manifest name and uses the suggested directory when the package is absent.

## Verify the target

Complete the authoring workflow checks, then exercise the new kind in a temporary repository. Use the repository authoring entrypoint to load unpublished definitions. Point add at the project directory created by init.

```bash
TMP_REPO="$(mktemp -d)"
trap 'rm -rf "$TMP_REPO"' EXIT
bun apps/cli/src/authoring.ts init test-app --yes --root "$TMP_REPO"
bun apps/cli/src/authoring.ts add --yes --root "$TMP_REPO/test-app" --target worker/jobs --dry-run
```

For a missing target, check registration and visibility. For incompatible modules, check their `on` selectors. For a missing required module, check the exact ModuleId and that `moduleRegistry.ts` registers its feature.

See [identity contracts](../domain/identity.md "defines path behavior") and [catalog architecture](../architecture/catalog.md "owns target definitions").

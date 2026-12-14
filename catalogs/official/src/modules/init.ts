import { defineModules, type ModuleInput } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { localGrafanaSection, testing } from "../workspaceGuides";

const template = templates(new URL("../../templates/", import.meta.url));

const gitInitModule: ModuleInput = {
  id: "workspace-devenv-git",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Git",
  description: "Initialize a git repository with an initial commit",
  visibility: "internal",
  categories: ["git"],
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [
    {
      _tag: "required-target",
      identity: {
        kind: "workspace",
        name: "root",
      },
    },
  ],
  contributions: [],
  scripts: [
    {
      label: "Initialize git repository and create initial commit",
      command:
        'test "$(git rev-parse --show-toplevel 2>/dev/null)" = "$PWD" || (git init --initial-branch=main && git add -A && git commit -m "initial commit")',
      phase: "post-finalize",
    },
  ],
};

const nixFlakeModule: ModuleInput = {
  id: "workspace-devenv-nix-flake",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Nix Flake",
  description: "Declarative development environment with Nix",
  visibility: "internal",
  categories: ["devenv"],
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [
    {
      _tag: "required-target",
      identity: {
        kind: "workspace",
        name: "root",
      },
    },
  ],
  contributions: [
    {
      _tag: "file",
      path: "{{stack:targetPath}}/flake.nix",
      contents: template("./workspace-devenv-nix-flake/flake.nix"),
    },
    {
      _tag: "file",
      path: "{{stack:targetPath}}/.envrc",
      contents: template("./workspace-devenv-nix-flake/.envrc"),
    },
  ],
  nextSteps: [
    "Nix Flake: Install Nix with flakes enabled (https://github.com/DeterminateSystems/nix-installer)",
    "Nix Flake: Run `git add flake.nix .envrc` then `nix develop` to enter the dev shell",
    "Nix Flake: Or use direnv: install direnv, then run `direnv allow`",
  ],
};

const devcontainerModule: ModuleInput = {
  id: "workspace-devenv-devcontainer",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Dev Container",
  description: "VS Code/GitHub Codespaces development container",
  visibility: "internal",
  categories: ["devenv"],
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [
    {
      _tag: "required-target",
      identity: {
        kind: "workspace",
        name: "root",
      },
    },
  ],
  contributions: [
    {
      _tag: "file",
      path: "{{stack:targetPath}}/.devcontainer/devcontainer.json",
      contents: template(
        "./workspace-devenv-devcontainer/.devcontainer/devcontainer.json",
      ),
    },
  ],
  nextSteps: [
    "Dev Container: Open in VS Code and run 'Dev Containers: Reopen in Container'",
    "Dev Container: Or create a GitHub Codespace from the repository",
  ],
};

const localGrafanaModule: ModuleInput = {
  id: "workspace-telemetry-lgtm",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Local Grafana",
  description:
    "Inspect OTLP traces, metrics, and logs in a local Grafana container",
  categories: ["devenv"],
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [],
  contributions: [
    {
      _tag: "file",
      path: "{{stack:targetPath}}/tools/telemetry/compose.telemetry.yaml",
      contents: template("./workspace-telemetry-lgtm/compose.telemetry.yaml"),
      conflictOnModify: true,
    },
    {
      _tag: "file",
      path: "{{stack:targetPath}}/tools/telemetry/telemetry-compose.sh",
      contents: template("./workspace-telemetry-lgtm/telemetry-compose.sh"),
      conflictOnModify: true,
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: "telemetry:up",
      value: "bash tools/telemetry/telemetry-compose.sh up -d --wait",
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: "telemetry:down",
      value: "bash tools/telemetry/telemetry-compose.sh down",
    },
    localGrafanaSection,
  ],
  nextSteps: [
    "Start Local Grafana from the workspace root with `{{stack:runCommand}} telemetry:up`. See .docs/development/telemetry.md for the OTLP endpoint and shutdown command.",
  ],
};

const huskyModule: ModuleInput = {
  id: "workspace-devenv-husky",
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Husky + lint-staged",
  description: "Run staged-file format and lint tasks before each commit",
  visibility: "internal",
  categories: ["devenv"],
  supportedOn: [{ _tag: "kind", kind: "workspace" }],
  dependencies: [
    {
      _tag: "required-module",
      target: "self",
      moduleId: "workspace-devenv-git",
    },
  ],
  contributions: [
    {
      _tag: "file",
      path: "{{stack:targetPath}}/.husky/pre-commit",
      contents: template("./workspace-devenv-husky/.husky/pre-commit"),
    },
    {
      _tag: "file",
      path: "{{stack:#if runtime=bun}}{{stack:targetPath}}/.lintstagedrc.json{{stack:/if}}{{stack:#if runtime=node}}{{stack:targetPath}}/.lintstagedrc.json{{stack:/if}}",
      contents: template("./workspace-devenv-husky/.lintstagedrc.json"),
    },
    {
      _tag: "file",
      path: "{{stack:#if runtime=deno}}{{stack:targetPath}}/.lintstagedrc.json{{stack:/if}}",
      contents: template("./workspace-devenv-husky/.lintstagedrc.deno.json"),
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "devDependencies",
      name: "husky",
      value: "9.1.7",
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "devDependencies",
      name: "lint-staged",
      value: "17.6.0",
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: "postprepare",
      value: "husky",
    },
    {
      _tag: "pkg-json-entry",
      path: "{{stack:targetPath}}/package.json",
      field: "scripts",
      name: "lint-staged",
      value: "lint-staged",
    },
  ],
  scripts: [
    {
      label: "Install Git hooks",
      command:
        "{{stack:#if runtime=deno}}deno task postprepare{{stack:/if}}{{stack:#if runtime=bun}}bun run postprepare{{stack:/if}}{{stack:#if runtime=node}}{{stack:packageManager}} run postprepare{{stack:/if}}",
      phase: "post-finalize",
    },
  ],
};

export const initModules = defineModules(import.meta.url, [
  {
    id: "workspace-agents-md",
    title: "Agent Instructions",
    description:
      "Point agents to workspace checks and installed project guides",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    supportedRuntimes: ["bun", "node", "deno"],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/AGENTS.md",
        contents: template("./workspace-agents-md/AGENTS.md"),
        previousContents: "",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.docs/agents/effect-guidance.md",
        contents: template("./workspace-agents-md/effect-guidance.md"),
        previousContents: template(
          "./workspace-agents-md/effect-guidance.before-ignore-instructions.md",
        ),
        conflictOnModify: true,
      },
    ],
  },
  {
    id: "workspace-typescript-6",
    configurationValue: "6",
    configurationDefaults: ["deno"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "TypeScript 6",
    description: "TypeScript 6 with the Effect language-service plugin",
    visibility: "internal",
    categories: ["typescript"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "@effect/language-service",
        value: "^0.87.5",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "typescript",
        value: "6.0.3",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "prepare",
        value: "effect-language-service patch",
      },
    ],
  },
  {
    id: "workspace-typescript-7",
    configurationValue: "7",
    configurationDefaults: ["bun", "node"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "TypeScript 7",
    description: "TypeScript 7 with the native Effect TypeScript-Go server",
    visibility: "internal",
    categories: ["typescript"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "@effect/tsgo",
        value: "0.74.1",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "typescript",
        value: "7.0.2",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "prepare",
        value:
          "effect-tsgo patch{{stack:#if effectOxlint}} --oxlint{{stack:/if}}",
      },
    ],
    nextSteps: [
      "TypeScript 7: Configure your editor to use Effect TSGo as its sole TypeScript language server.",
    ],
  },
  {
    id: "workspace-monorepo-turbo",
    configurationValue: "turbo",
    title: "Turborepo",
    description: "Monorepo build orchestration with caching",
    visibility: "internal",
    categories: ["monorepo"],
    conflictsWith: ["workspace-monorepo-vite-plus", "workspace-monorepo-nx"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/turbo.json",
        contents: template("./workspace-monorepo-turbo/turbo.json"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "turbo",
        value: "^2.11.11",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "turbo run build",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "turbo run dev",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "type-check",
        value: "turbo run type-check",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value:
          "turbo run clean && git clean -xdf node_modules .cache .turbo dist tsconfig.tsbuildinfo",
      },
    ],
  },
  {
    id: "workspace-monorepo-nx",
    configurationValue: "nx",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Nx",
    description:
      "Package-based monorepo task orchestration and caching with Nx",
    visibility: "internal",
    categories: ["monorepo"],
    conflictsWith: ["workspace-monorepo-turbo", "workspace-monorepo-vite-plus"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      // Bun recipes hash the lockfile through sharedGlobals so lockfile changes
      // invalidate every task without Nx lockfile analysis.
      // Nx source analysis imports TypeScript's JavaScript API, which native TS7 does
      // not expose. Generated projects declare cross-project dependencies in package
      // manifests, so Nx can build the project graph without source analysis.
      {
        _tag: "file",
        path: "{{stack:targetPath}}/nx.json",
        contents: template("./workspace-monorepo-nx/nx.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/hash-env.mjs",
        contents: template("./workspace-monorepo-nx/scripts/hash-env.mjs"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "nx",
        // Nx 24.0.7 declares a peer range that excludes TypeScript 7.
        value: "24.0.6",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "nx run-many -t build",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "nx run-many -t dev",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "type-check",
        value: "nx run-many -t type-check",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value:
          "nx reset && nx run-many -t clean && git clean -xdf node_modules .cache .nx/cache .nx/workspace-data dist tsconfig.tsbuildinfo",
      },
    ],
  },
  {
    id: "workspace-monorepo-vite-plus",
    configurationValue: "vite-plus",
    configurationDefaults: ["bun", "node"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Vite+",
    description: "Monorepo task orchestration and caching with Vite+",
    visibility: "internal",
    categories: ["monorepo"],
    conflictsWith: ["workspace-monorepo-turbo", "workspace-monorepo-nx"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vite.config.ts",
        contents: template("./workspace-monorepo-vite-plus/vite.config.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "vite-plus",
        value: "1.6.0",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "vp run -r build",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        // Keep the recursive root scripts out of both package selections.
        value:
          'vp run --filter "mcp-ui*..." --filter "!./" build && vp run --filter "*" --filter "!./" --parallel --no-cache dev',
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "type-check",
        value: "vp run -r type-check",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "clean",
        value:
          'vp cache clean && vp run --no-cache --filter "./apps/**" --filter "./packages/**" clean && git clean -xdf node_modules .cache dist tsconfig.tsbuildinfo',
      },
    ],
    nextSteps: [
      "Vite+: Install the separate global `vp` executable (https://viteplus.dev/guide/)",
    ],
  },
  {
    id: "workspace-quality-biome",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Biome Configuration",
    description: "Shared Biome dependency and configuration",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/biome.jsonc",
        contents: template("./workspace-quality-biome/biome.jsonc"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.vscode/settings.json",
        contents: template("./workspace-quality-biome/.vscode/settings.json"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "@biomejs/biome",
        value: "2.6.7",
      },
    ],
  },
  {
    id: "workspace-quality-biome-lint",
    configurationValue: "biome",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Biome Linting",
    description: "Fast linter with recommended defaults",
    visibility: "internal",
    categories: ["lint"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "workspace-quality-biome",
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "lint",
        value: "biome lint",
      },
    ],
  },
  {
    id: "workspace-quality-biome-format",
    configurationValue: "biome",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Biome Formatting",
    description: "Fast formatter with recommended defaults",
    visibility: "internal",
    categories: ["format"],
    conflictsWith: ["workspace-quality-dprint", "workspace-quality-oxfmt"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-module",
        target: "self",
        moduleId: "workspace-quality-biome",
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format",
        value: "biome check --write",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format:check",
        value: "biome check",
      },
    ],
  },
  {
    id: "workspace-quality-oxfmt",
    configurationValue: "oxfmt",
    configurationDefaults: ["bun", "node"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "oxfmt",
    description: "High-performance formatter for the JavaScript ecosystem",
    visibility: "internal",
    categories: ["format"],
    conflictsWith: [
      "workspace-quality-biome-format",
      "workspace-quality-dprint",
    ],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.oxfmtrc.jsonc",
        contents: template("./workspace-quality-oxfmt/_oxfmtrc.jsonc"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.vscode/settings.json",
        contents: template("./workspace-quality-biome/.vscode/settings.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.vscode/extensions.json",
        contents: template("./workspace-quality-oxfmt/.vscode/extensions.json"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "oxfmt",
        value: "^0.78.0",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format",
        value: "oxfmt",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format:check",
        value: "oxfmt --check",
      },
    ],
  },
  {
    id: "workspace-quality-dprint",
    configurationValue: "dprint",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "dprint",
    description: "Fast pluggable formatter used by the Effect team",
    visibility: "internal",
    categories: ["format"],
    conflictsWith: [
      "workspace-quality-biome-format",
      "workspace-quality-oxfmt",
    ],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/dprint.json",
        contents: template("./workspace-quality-dprint/dprint.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/.vscode/settings.json",
        contents: template("./workspace-quality-biome/.vscode/settings.json"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "dprint",
        value: "^0.64.3",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format",
        value: "dprint fmt",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "format:check",
        value: "dprint check",
      },
    ],
  },
  {
    id: "workspace-quality-oxlint",
    configurationValue: "oxlint",
    configurationDefaults: ["bun", "node"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "oxlint",
    description: "Fast Rust-based linter used by the Effect team",
    visibility: "internal",
    categories: ["lint"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:#if monorepo=vite-plus}}{{stack:targetPath}}/oxlint.config.ts{{stack:/if}}",
        contents: template("./workspace-quality-oxlint/_oxlint.config.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:#if standaloneOxlint}}{{stack:targetPath}}/.oxlintrc.json{{stack:/if}}",
        contents: template("./workspace-quality-oxlint/_oxlintrc.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tools/oxlint.rules.{{stack:#if standaloneOxlint}}json{{stack:/if}}{{stack:#if monorepo=vite-plus}}ts{{stack:/if}}",
        contents: template("./workspace-quality-oxlint/oxlint.rules.txt"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "oxlint",
        value: "1.93.0",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if effectOxlint}}oxlint-tsgolint{{stack:/if}}",
        value: "7.0.2006",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "lint",
        value:
          "{{stack:#if monorepo=vite-plus}}vp lint{{stack:/if}}{{stack:#if standaloneOxlint}}oxlint{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "lint:fix",
        value:
          "{{stack:#if monorepo=vite-plus}}vp lint --fix{{stack:/if}}{{stack:#if standaloneOxlint}}oxlint --fix{{stack:/if}}",
      },
    ],
  },
  {
    id: "workspace-test-vitest",
    configurationValue: "vitest",
    configurationDefaults: ["bun", "node", "deno"],
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Vitest",
    description: "Unit and integration testing framework",
    visibility: "internal",
    categories: ["test"],
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [
      {
        _tag: "required-target",
        identity: {
          kind: "workspace",
          name: "root",
        },
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: `{{stack:targetPath}}/.docs/${testing.path}`,
        contents: template("./workspace-test-vitest/testing.md"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/vitest.config.ts",
        contents: template("./workspace-test-vitest/vitest.config.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "vitest",
        value: "^5.1.0",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "{{stack:#if runtime=bun}}test{{stack:/if}}{{stack:#if runtime=node}}test{{stack:/if}}",
        value:
          "{{stack:#if monorepo=turbo}}turbo run test{{stack:/if}}{{stack:#if monorepo=vite-plus}}vp run -r test{{stack:/if}}{{stack:#if monorepo=nx}}nx run-many -t test{{stack:/if}}",
      },
    ],
  },
  gitInitModule,
  nixFlakeModule,
  devcontainerModule,
  localGrafanaModule,
  huskyModule,
]);

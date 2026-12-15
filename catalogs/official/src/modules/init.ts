import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import * as Targets from "../targetRegistry";
import { localGrafanaSection, testing } from "../workspaceGuides";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const Git = Catalog.module("workspace-devenv-git", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Git",
  description: "Initialize a git repository with an initial commit",
  visibility: "internal",
  categories: ["git"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  scripts: [
    {
      label: "Initialize git repository and create initial commit",
      command:
        'test "$(git rev-parse --show-toplevel 2>/dev/null)" = "$PWD" || (git init --initial-branch=main && git add -A && git commit -m "initial commit")',
      phase: "post-finalize",
    },
  ],
});

const NixFlake = Catalog.module("workspace-devenv-nix-flake", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Nix Flake",
  description: "Declarative development environment with Nix",
  visibility: "internal",
  categories: ["devenv"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-devenv-nix-flake/flake.nix",
      Catalog.targetPath("flake.nix"),
    ),
    Catalog.copy(
      "templates/workspace-devenv-nix-flake/.envrc",
      Catalog.targetPath(".envrc"),
    ),
  ],
  nextSteps: [
    "Nix Flake: Install Nix with flakes enabled (https://github.com/DeterminateSystems/nix-installer)",
    "Nix Flake: Run `git add flake.nix .envrc` then `nix develop` to enter the dev shell",
    "Nix Flake: Or use direnv: install direnv, then run `direnv allow`",
  ],
});

const DevContainer = Catalog.module("workspace-devenv-devcontainer", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Dev Container",
  description: "VS Code/GitHub Codespaces development container",
  visibility: "internal",
  categories: ["devenv"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-devenv-devcontainer/.devcontainer/devcontainer.json",
      Catalog.targetPath(".devcontainer/devcontainer.json"),
    ),
  ],
  nextSteps: [
    "Dev Container: Open in VS Code and run 'Dev Containers: Reopen in Container'",
    "Dev Container: Or create a GitHub Codespace from the repository",
  ],
});

const LocalGrafana = Catalog.module("workspace-telemetry-lgtm", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Local Grafana",
  description:
    "Inspect OTLP traces, metrics, and logs in a local Grafana container",
  categories: ["devenv"],
  on: [Targets.Workspace],
  contributions: [
    Catalog.copy(
      "templates/workspace-telemetry-lgtm/compose.telemetry.yaml",
      Catalog.targetPath("tools/telemetry/compose.telemetry.yaml"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/workspace-telemetry-lgtm/telemetry-compose.sh",
      Catalog.targetPath("tools/telemetry/telemetry-compose.sh"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.script(
      "telemetry:up",
      "bash tools/telemetry/telemetry-compose.sh up -d --wait",
    ),
    pkg.script(
      "telemetry:down",
      "bash tools/telemetry/telemetry-compose.sh down",
    ),
    localGrafanaSection,
  ],
  nextSteps: [
    "Start Local Grafana from the workspace root with `{{stack:runCommand}} telemetry:up`. See .docs/development/telemetry.md for the OTLP endpoint and shutdown command.",
  ],
});

const Husky = Catalog.module("workspace-devenv-husky", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Husky + lint-staged",
  description: "Run staged-file format and lint tasks before each commit",
  visibility: "internal",
  categories: ["devenv"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresModule(Git)],
  contributions: [
    Catalog.copy(
      "templates/workspace-devenv-husky/.husky/pre-commit",
      Catalog.targetPath(".husky/pre-commit"),
    ),
    Catalog.copy(
      "templates/workspace-devenv-husky/.lintstagedrc.json",
      "{{stack:#if runtime=bun}}{{stack:targetPath}}/.lintstagedrc.json{{stack:/if}}{{stack:#if runtime=node}}{{stack:targetPath}}/.lintstagedrc.json{{stack:/if}}",
    ),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      Catalog.copy(
        "templates/workspace-devenv-husky/.lintstagedrc.deno.json",
        Catalog.targetPath(".lintstagedrc.json"),
      ),
    ]),
    pkg.devDependency("husky", "9.1.7"),
    pkg.devDependency("lint-staged", "17.6.0"),
    pkg.script("postprepare", "husky"),
    pkg.script("lint-staged", "lint-staged"),
  ],
  scripts: [
    {
      label: "Install Git hooks",
      command:
        "{{stack:#if runtime=deno}}deno task postprepare{{stack:/if}}{{stack:#if runtime=bun}}bun run postprepare{{stack:/if}}{{stack:#if runtime=node}}{{stack:packageManager}} run postprepare{{stack:/if}}",
      phase: "post-finalize",
    },
  ],
});

const AgentsMd = Catalog.module("workspace-agents-md", {
  title: "Agent Instructions",
  description: "Point agents to workspace checks and installed project guides",
  visibility: "internal",
  on: [Targets.Workspace],
  supportedRuntimes: ["bun", "node", "deno"],
  contributions: [
    Catalog.copy(
      "templates/workspace-agents-md/AGENTS.md",
      Catalog.targetPath("AGENTS.md"),
      {
        previousContents: "",
      },
    ),
    Catalog.copy(
      "templates/workspace-agents-md/effect-guidance.md",
      Catalog.targetPath(".docs/agents/effect-guidance.md"),
      {
        previousContents: Catalog.template(
          "templates/workspace-agents-md/effect-guidance.before-ignore-instructions.md",
        ),
        conflictOnModify: true,
      },
    ),
  ],
});

const TypeScript6 = Catalog.module("workspace-typescript-6", {
  configures: {
    setting: "typescript",
    value: "6",
    defaultFor: ["deno"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "TypeScript 6",
  description: "TypeScript 6 with the Effect language-service plugin",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    pkg.devDependency("@effect/language-service", "^0.87.5"),
    pkg.devDependency("typescript", "6.0.3"),
    pkg.script("prepare", "effect-language-service patch"),
  ],
});

const TypeScript7 = Catalog.module("workspace-typescript-7", {
  configures: {
    setting: "typescript",
    value: "7",
    defaultFor: ["bun", "node"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "TypeScript 7",
  description: "TypeScript 7 with the native Effect TypeScript-Go server",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    pkg.devDependency("@effect/tsgo", "0.74.1"),
    pkg.devDependency("typescript", "7.0.2"),
    pkg.script(
      "prepare",
      "effect-tsgo patch{{stack:#if effectOxlint}} --oxlint{{stack:/if}}",
    ),
  ],
  nextSteps: [
    "TypeScript 7: Configure your editor to use Effect TSGo as its sole TypeScript language server.",
  ],
});

const Turbo = Catalog.module("workspace-monorepo-turbo", {
  configures: {
    setting: "monorepo",
    value: "turbo",
  },
  title: "Turborepo",
  description: "Monorepo build orchestration with caching",
  visibility: "internal",
  conflictsWith: ["workspace-monorepo-vite-plus", "workspace-monorepo-nx"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-monorepo-turbo/turbo.json",
      Catalog.targetPath("turbo.json"),
    ),
    pkg.devDependency("turbo", "^2.11.11"),
    pkg.script("build", "turbo run build"),
    pkg.script("dev", "turbo run dev"),
    pkg.script("type-check", "turbo run type-check"),
    pkg.script(
      "clean",
      "turbo run clean && git clean -xdf node_modules .cache .turbo dist tsconfig.tsbuildinfo",
    ),
  ],
});

const Nx = Catalog.module("workspace-monorepo-nx", {
  configures: {
    setting: "monorepo",
    value: "nx",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Nx",
  description: "Package-based monorepo task orchestration and caching with Nx",
  visibility: "internal",
  conflictsWith: ["workspace-monorepo-turbo", "workspace-monorepo-vite-plus"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    // Bun recipes hash the lockfile through sharedGlobals so lockfile changes
    // invalidate every task without Nx lockfile analysis.
    // Nx source analysis imports TypeScript's JavaScript API, which native TS7 does
    // not expose. Generated projects declare cross-project dependencies in package
    // manifests, so Nx can build the project graph without source analysis.
    Catalog.copy(
      "templates/workspace-monorepo-nx/nx.json",
      Catalog.targetPath("nx.json"),
    ),
    Catalog.copy(
      "templates/workspace-monorepo-nx/scripts/hash-env.mjs",
      Catalog.targetPath("scripts/hash-env.mjs"),
    ),
    // Nx 24.0.7 declares a peer range that excludes TypeScript 7.
    pkg.devDependency("nx", "24.0.6"),
    pkg.script("build", "nx run-many -t build"),
    pkg.script("dev", "nx run-many -t dev"),
    pkg.script("type-check", "nx run-many -t type-check"),
    pkg.script(
      "clean",
      "nx reset && nx run-many -t clean && git clean -xdf node_modules .cache .nx/cache .nx/workspace-data dist tsconfig.tsbuildinfo",
    ),
  ],
});

const VitePlus = Catalog.module("workspace-monorepo-vite-plus", {
  configures: {
    setting: "monorepo",
    value: "vite-plus",
    defaultFor: ["bun", "node"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Vite+",
  description: "Monorepo task orchestration and caching with Vite+",
  visibility: "internal",
  conflictsWith: ["workspace-monorepo-turbo", "workspace-monorepo-nx"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-monorepo-vite-plus/vite.config.ts",
      Catalog.targetPath("vite.config.ts"),
    ),
    pkg.devDependency("vite-plus", "1.6.0"),
    pkg.script("build", "vp run -r build"),
    // Keep the recursive root scripts out of both package selections.
    pkg.script(
      "dev",
      'vp run --filter "mcp-ui*..." --filter "!./" build && vp run --filter "*" --filter "!./" --parallel --no-cache dev',
    ),
    pkg.script("type-check", "vp run -r type-check"),
    pkg.script(
      "clean",
      'vp cache clean && vp run --no-cache --filter "./apps/**" --filter "./packages/**" clean && git clean -xdf node_modules .cache dist tsconfig.tsbuildinfo',
    ),
  ],
  nextSteps: [
    "Vite+: Install the separate global `vp` executable (https://viteplus.dev/guide/)",
  ],
});

const Biome = Catalog.module("workspace-quality-biome", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Biome Configuration",
  description: "Shared Biome dependency and configuration",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-quality-biome/biome.jsonc",
      Catalog.targetPath("biome.jsonc"),
    ),
    Catalog.copy(
      "templates/workspace-quality-biome/.vscode/settings.json",
      Catalog.targetPath(".vscode/settings.json"),
    ),
    pkg.devDependency("@biomejs/biome", "2.6.7"),
  ],
});

const BiomeLint = Catalog.module("workspace-quality-biome-lint", {
  configures: {
    setting: "lint",
    value: "biome",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Biome Linting",
  description: "Fast linter with recommended defaults",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresModule(Biome)],
  contributions: [pkg.script("lint", "biome lint")],
});

const BiomeFormat = Catalog.module("workspace-quality-biome-format", {
  configures: {
    setting: "format",
    value: "biome",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Biome Formatting",
  description: "Fast formatter with recommended defaults",
  visibility: "internal",
  conflictsWith: ["workspace-quality-dprint", "workspace-quality-oxfmt"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresModule(Biome)],
  contributions: [
    pkg.script("format", "biome check --write"),
    pkg.script("format:check", "biome check"),
  ],
});

const Oxfmt = Catalog.module("workspace-quality-oxfmt", {
  configures: {
    setting: "format",
    value: "oxfmt",
    defaultFor: ["bun", "node"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "oxfmt",
  description: "High-performance formatter for the JavaScript ecosystem",
  visibility: "internal",
  conflictsWith: ["workspace-quality-biome-format", "workspace-quality-dprint"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-quality-oxfmt/_oxfmtrc.jsonc",
      Catalog.targetPath(".oxfmtrc.jsonc"),
    ),
    Catalog.copy(
      "templates/workspace-quality-biome/.vscode/settings.json",
      Catalog.targetPath(".vscode/settings.json"),
    ),
    Catalog.copy(
      "templates/workspace-quality-oxfmt/.vscode/extensions.json",
      Catalog.targetPath(".vscode/extensions.json"),
    ),
    pkg.devDependency("oxfmt", "^0.78.0"),
    pkg.script("format", "oxfmt"),
    pkg.script("format:check", "oxfmt --check"),
  ],
});

const Dprint = Catalog.module("workspace-quality-dprint", {
  configures: {
    setting: "format",
    value: "dprint",
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "dprint",
  description: "Fast pluggable formatter used by the Effect team",
  visibility: "internal",
  conflictsWith: ["workspace-quality-biome-format", "workspace-quality-oxfmt"],
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-quality-dprint/dprint.json",
      Catalog.targetPath("dprint.json"),
    ),
    Catalog.copy(
      "templates/workspace-quality-biome/.vscode/settings.json",
      Catalog.targetPath(".vscode/settings.json"),
    ),
    pkg.devDependency("dprint", "^0.64.3"),
    pkg.script("format", "dprint fmt"),
    pkg.script("format:check", "dprint check"),
  ],
});

const Oxlint = Catalog.module("workspace-quality-oxlint", {
  configures: {
    setting: "lint",
    value: "oxlint",
    defaultFor: ["bun", "node"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "oxlint",
  description: "Fast Rust-based linter used by the Effect team",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    ...Catalog.when(Catalog.User.monorepo.is("vite-plus"), [
      Catalog.copy(
        "templates/workspace-quality-oxlint/_oxlint.config.ts",
        Catalog.targetPath("oxlint.config.ts"),
        {
          conflictOnModify: true,
        },
      ),
    ]),
    Catalog.copy(
      "templates/workspace-quality-oxlint/_oxlintrc.json",
      "{{stack:#if standaloneOxlint}}{{stack:targetPath}}/.oxlintrc.json{{stack:/if}}",
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/workspace-quality-oxlint/oxlint.rules.txt",
      Catalog.targetPath(
        "tools/oxlint.rules.{{stack:#if standaloneOxlint}}json{{stack:/if}}{{stack:#if monorepo=vite-plus}}ts{{stack:/if}}",
      ),
      {
        conflictOnModify: true,
      },
    ),
    pkg.devDependency("oxlint", "1.93.0"),
    pkg.devDependency(
      "{{stack:#if effectOxlint}}oxlint-tsgolint{{stack:/if}}",
      "7.0.2006",
    ),
    pkg.script(
      "lint",
      "{{stack:#if monorepo=vite-plus}}vp lint{{stack:/if}}{{stack:#if standaloneOxlint}}oxlint{{stack:/if}}",
    ),
    pkg.script(
      "lint:fix",
      "{{stack:#if monorepo=vite-plus}}vp lint --fix{{stack:/if}}{{stack:#if standaloneOxlint}}oxlint --fix{{stack:/if}}",
    ),
  ],
});

const Vitest = Catalog.module("workspace-test-vitest", {
  configures: {
    setting: "test",
    value: "vitest",
    defaultFor: ["bun", "node", "deno"],
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Vitest",
  description: "Unit and integration testing framework",
  visibility: "internal",
  on: [Targets.Workspace],
  dependencies: [Catalog.requiresTarget(Targets.Workspace.named("root"))],
  contributions: [
    Catalog.copy(
      "templates/workspace-test-vitest/testing.md",
      Catalog.targetPath(`.docs/${testing.path}`),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/workspace-test-vitest/vitest.config.ts",
      Catalog.targetPath("vitest.config.ts"),
    ),
    pkg.devDependency("vitest", "^5.1.0"),
    pkg.script(
      "{{stack:#if runtime=bun}}test{{stack:/if}}{{stack:#if runtime=node}}test{{stack:/if}}",
      "{{stack:#if monorepo=turbo}}turbo run test{{stack:/if}}{{stack:#if monorepo=vite-plus}}vp run -r test{{stack:/if}}{{stack:#if monorepo=nx}}nx run-many -t test{{stack:/if}}",
    ),
  ],
});

export const initModules = Effect.gen(function* () {
  yield* AgentsMd;
  yield* TypeScript6;
  yield* TypeScript7;
  yield* Turbo;
  yield* Nx;
  yield* VitePlus;
  yield* Biome;
  yield* BiomeLint;
  yield* BiomeFormat;
  yield* Oxfmt;
  yield* Dprint;
  yield* Oxlint;
  yield* Vitest;
  yield* Git;
  yield* NixFlake;
  yield* DevContainer;
  yield* LocalGrafana;
  yield* Husky;
});

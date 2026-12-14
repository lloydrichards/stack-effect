import { defineModules, envExample } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";
import { EFFECT_VERSION } from "../dependencies";
import { database, workspaceGuide } from "../workspaceGuides";

const template = templates(new URL("../../templates/", import.meta.url));

const sqliteGuide = workspaceGuide(
  database,
  "sqlite",
  "SQLite Guide",
  "./package-db-sqlite/database.md",
);

const postgresGuide = workspaceGuide(
  database,
  "postgres",
  "Postgres Guide",
  "./package-db-postgres/database.md",
);

const migrationTelemetry = {
  _tag: "file",
  path: "{{stack:targetPath}}/src/internal/MigrationTelemetry.ts",
  contents: template("./package-db-sqlite/src/internal/MigrationTelemetry.ts"),
  when: "telemetryEnabled",
} as const;

export const packageModules = defineModules(import.meta.url, [
  sqliteGuide.module,
  postgresGuide.module,
  {
    id: "package-library",
    visibility: "internal",
    supportedRuntimes: ["bun", "node"],
    title: "Legacy Shared Package Publishing",
    description:
      "A small ESM library with compiled JavaScript and TypeScript declarations",
    supportedOn: [{ _tag: "kind", kind: "package" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/index.ts",
        contents: template("./package-library/src/index.ts"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/tsconfig.build.json",
        contents: template("./package-library/tsconfig.build.json"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/clean.mjs",
        contents: template("./package-library/scripts/clean.mjs"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/example.mjs",
        contents: template("./package-library/scripts/example.mjs"),
        conflictOnModify: true,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/README.md",
        contents: template("./package-library/README.md"),
        conflictOnModify: true,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: ".",
        value: "./dist/index.js",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "build",
        value: "node scripts/clean.mjs && tsc -p tsconfig.build.json",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "pack",
        value: "npm run build && npm pack",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "dev",
        value: "tsc -p tsconfig.build.json --watch",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "example",
        value: "npm run build && node scripts/example.mjs",
      },
    ],
    nextSteps: [
      "Library: run `npm run example` from {{stack:targetPath}} to try the greeting, edit src/index.ts, then run `npm run pack` from {{stack:targetPath}}. Choose an npm package name in package.json and a license before publishing; see {{stack:targetPath}}/README.md. Node and npm are required for packaging.",
    ],
  },
  {
    id: "package-ai-core",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Model Setup (Anthropic)",
    description:
      "Anthropic language model configuration and workflow utilities",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package",
          name: "domain",
        },
        moduleId: "domain-chat-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/LanguageModel.ts",
        contents: template("./package-ai-core/src/LanguageModel.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/workflow/MailboxEvents.ts",
        contents: template("./package-ai-core/src/workflow/MailboxEvents.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@effect/ai-anthropic",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./LanguageModel",
        value: "./src/LanguageModel.ts",
      },
    ],
  },
  {
    id: "package-ai-toolkit-think",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Think Toolkit",
    description:
      "A think tool for sharing a brief progress note or plan with the user",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/ThinkToolkit.ts",
        contents: template(
          "./package-ai-toolkit-think/src/toolkits/ThinkToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./ThinkToolkit",
        value: "./src/toolkits/ThinkToolkit.ts",
      },
    ],
  },
  {
    id: "package-ai-toolkit-datetime",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Date and Time Toolkit",
    description:
      "Timezone-aware date and time tool for time-sensitive agent behavior",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/DateTimeToolkit.ts",
        contents: template(
          "./package-ai-toolkit-datetime/src/toolkits/DateTimeToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./DateTimeToolkit",
        value: "./src/toolkits/DateTimeToolkit.ts",
      },
    ],
  },
  {
    id: "package-ai-toolkit-math",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Math Toolkit",
    description: "Deterministic arithmetic evaluator for safe math computation",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/MathToolkit.ts",
        contents: template(
          "./package-ai-toolkit-math/src/toolkits/MathToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./MathToolkit",
        value: "./src/toolkits/MathToolkit.ts",
      },
    ],
  },
  {
    id: "package-ai-chat-toolkit-datetime",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Date and Time Tools for Chat",
    description: "Attach the shared date and time toolkit to the chat service",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-chat-service",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-toolkit-datetime",
      },
    ],
    contributions: [
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "DateTimeToolkit",
        import: {
          moduleSpecifier: "../toolkits/DateTimeToolkit",
          namedImports: ["DateTimeToolkit"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkitHandlers",
        functionName: "Layer.mergeAll",
        argument: "DateTimeToolkitHandlers",
        import: {
          moduleSpecifier: "../toolkits/DateTimeToolkit",
          namedImports: ["DateTimeToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "package-ai-chat-toolkit-math",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Math Tools for Chat",
    description:
      "Attach the shared deterministic math toolkit to the chat service",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-chat-service",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-toolkit-math",
      },
    ],
    contributions: [
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "MathToolkit",
        import: {
          moduleSpecifier: "../toolkits/MathToolkit",
          namedImports: ["MathToolkit"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkitHandlers",
        functionName: "Layer.mergeAll",
        argument: "MathToolkitHandlers",
        import: {
          moduleSpecifier: "../toolkits/MathToolkit",
          namedImports: ["MathToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "package-ai-toolkit-memory",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Memory Tools for Chat",
    description: "In-memory key-value scratchpad for a chat",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/MemoryToolkit.ts",
        contents: template(
          "./package-ai-toolkit-memory/src/toolkits/MemoryToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./MemoryToolkit",
        value: "./src/toolkits/MemoryToolkit.ts",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "MemoryToolkit",
        import: {
          moduleSpecifier: "../toolkits/MemoryToolkit",
          namedImports: ["MemoryToolkit"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkitHandlers",
        functionName: "Layer.mergeAll",
        argument: "MemoryToolkitHandlers",
        import: {
          moduleSpecifier: "../toolkits/MemoryToolkit",
          namedImports: ["MemoryToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "package-ai-toolkit-plan",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Planning Tools for Chat",
    description:
      "Structured task tracking that forces plan-before-act discipline",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/toolkits/PlanToolkit.ts",
        contents: template(
          "./package-ai-toolkit-plan/src/toolkits/PlanToolkit.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./PlanToolkit",
        value: "./src/toolkits/PlanToolkit.ts",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "PlanToolkit",
        import: {
          moduleSpecifier: "../toolkits/PlanToolkit",
          namedImports: ["PlanToolkit"],
        },
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        targetVariable: "ChatToolkitHandlers",
        functionName: "Layer.mergeAll",
        argument: "PlanToolkitHandlers",
        import: {
          moduleSpecifier: "../toolkits/PlanToolkit",
          namedImports: ["PlanToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "package-ai-chat-service",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "AI Chat Service",
    description:
      "AI chat service with agentic loop for streaming tool-augmented conversations",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package-ai",
          name: "ai",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package",
          name: "domain",
        },
        moduleId: "domain-chat-contracts",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-core",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package-ai",
          name: "ai",
        },
        moduleId: "package-ai-toolkit-think",
      },
    ],
    children: [
      {
        moduleId: "package-ai-chat-toolkit-datetime",
        requirement: "optional",
      },
      {
        moduleId: "package-ai-chat-toolkit-math",
        requirement: "optional",
      },
      {
        moduleId: "package-ai-toolkit-memory",
        requirement: "optional",
      },
      {
        moduleId: "package-ai-toolkit-plan",
        requirement: "optional",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/AiChatService.ts",
        contents: template(
          "./package-ai-chat-service/src/services/AiChatService.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./AiChatService",
        value: "./src/services/AiChatService.ts",
      },
    ],
  },
  {
    id: "package-db-sqlite",
    projectDatabase: {
      title: "SQLite",
      capability: "db-sql",
      target: { kind: "package-db", name: "db" },
    },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "SQLite Database",
    description: "Reusable Effect SQL SQLite package with migrations",
    provides: ["db-sql"],
    supportedOn: [{ _tag: "kind", kind: "package-db" }],
    dependencies: [sqliteGuide.dependency],
    contributions: [
      envExample("DATABASE_FILE", {
        group: "Database",
      }),
      envExample("MIGRATIONS_DIRECTORY", {
        group: "Database",
        comment: "Absolute path to the SQLite migrations directory.",
      }),
      {
        _tag: "file",
        path: "{{stack:#if runtime=deno}}{{stack:targetPath}}/src/DenoSqliteCompat.ts{{stack:/if}}",
        contents: template("./package-db-sqlite/src/DenoSqliteCompat.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Database.ts",
        contents: template("./package-db-sqlite/src/Database.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/RuntimePaths.ts",
        contents: template("./package-db-sqlite/src/RuntimePaths.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Migrations.ts",
        contents: template("./package-db-sqlite/src/Migrations.ts"),
      },
      migrationTelemetry,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/HealthCheck.ts",
        contents: template("./package-db-sqlite/src/HealthCheck.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/migrations/0001_create_db_health.ts",
        contents: template(
          "./package-db-sqlite/src/migrations/0001_create_db_health.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/migrate.ts",
        contents: template("./package-db-sqlite/scripts/migrate.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/tsconfig.json",
        contents: template("./package-db-sqlite/scripts/tsconfig.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/health.ts",
        contents: template("./package-db-sqlite/scripts/health.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/platform-deno{{stack:/if}}",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "{{stack:#if runtime=bun}}@effect/sql-sqlite-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/sql-sqlite-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/sql-sqlite-node{{stack:/if}}",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}tsx{{stack:/if}}",
        value: "^4.23.15",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}@types/node{{stack:/if}}{{stack:#if runtime=deno}}@types/node{{stack:/if}}",
        value: "^26.6.6",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Database",
        value: "./src/Database.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./HealthCheck",
        value: "./src/HealthCheck.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Migrations",
        value: "./src/Migrations.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "db:migrate",
        value:
          "{{stack:#if runtime=bun}}bun run scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-ffi scripts/migrate.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "db:health",
        value:
          "{{stack:#if runtime=bun}}bun run scripts/health.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/health.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-ffi scripts/health.ts{{stack:/if}}",
      },
    ],
    nextSteps: [
      "SQLite Database: Defaults use the nearest `stack.effect.json` above the deployed module. The default `packages/db` target uses `data/app.sqlite`. Named packages store the database at `data/<package-path>/app.sqlite`. Migrations live at `{{stack:targetPath}}/src/migrations`. Explicit `DATABASE_FILE` values, including relative paths and `:memory:`, are unchanged.",
      "SQLite deployment: Keep that project marker above the deployed module, or set absolute `DATABASE_FILE` and `MIGRATIONS_DIRECTORY` paths. Deploy runtime-loadable migration assets and their dependencies; relative `MIGRATIONS_DIRECTORY` values are rejected.",
    ],
  },
  {
    id: "package-db-postgres",
    projectDatabase: {
      title: "Postgres",
      capability: "db-sql",
      target: { kind: "package-db", name: "db" },
    },
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Postgres Database",
    description: "Reusable Effect SQL Postgres package with migrations",
    provides: ["db-sql"],
    supportedOn: [{ _tag: "kind", kind: "package-db" }],
    dependencies: [postgresGuide.dependency],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Database.ts",
        contents: template("./package-db-postgres/src/Database.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/Migrations.ts",
        contents: template("./package-db-postgres/src/Migrations.ts"),
      },
      migrationTelemetry,
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/HealthCheck.ts",
        contents: template("./package-db-sqlite/src/HealthCheck.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/migrations/0001_create_db_health.ts",
        contents: template(
          "./package-db-postgres/src/migrations/0001_create_db_health.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/migrate.ts",
        contents: template("./package-db-sqlite/scripts/migrate.ts"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/tsconfig.json",
        contents: template("./package-db-sqlite/scripts/tsconfig.json"),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/scripts/health.ts",
        contents: template("./package-db-sqlite/scripts/health.ts"),
      },
      envExample("DATABASE_URL", {
        group: "Database",
        value:
          "postgres://stack_effect:stack_effect@localhost:5432/stack_effect",
      }),
      envExample("DATABASE_MAX_CONNECTIONS", {
        group: "Database",
        value: "10",
      }),
      envExample("POSTGRES_PORT", {
        group: "Database",
        value: "5432",
      }),
      envExample("COMPOSE_PROJECT_NAME", {
        group: "Database",
        comment: "Use a distinct Compose project name for each local database.",
      }),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/docker-compose.yml",
        contents: template("./package-db-postgres/docker-compose.yml"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/platform-deno{{stack:/if}}",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@effect/sql-pg",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}tsx{{stack:/if}}",
        value: "^4.23.15",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "{{stack:#if runtime=node}}@types/node{{stack:/if}}",
        value: "^24.0.0",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Database",
        value: "./src/Database.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./HealthCheck",
        value: "./src/HealthCheck.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./Migrations",
        value: "./src/Migrations.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "db:migrate",
        value:
          "{{stack:#if runtime=bun}}bun run scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-net scripts/migrate.ts{{stack:/if}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "db:health",
        value:
          "{{stack:#if runtime=bun}}bun run scripts/health.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/health.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-net scripts/health.ts{{stack:/if}}",
      },
    ],
    nextSteps: [
      "Postgres Database: Copy `{{stack:targetPath}}/.env.example` to `{{stack:targetPath}}/.env`, update the connection settings if needed, then start Postgres with `docker compose --env-file {{stack:targetPath}}/.env -f {{stack:targetPath}}/docker-compose.yml up -d` before running database scripts.",
    ],
  },
  {
    id: "package-db-todo-repository",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Todo Repository",
    description:
      "Persistent Todo CRUD repository over the selected SQL database",
    supportedOn: [{ _tag: "kind", kind: "package-db" }],
    dependencies: [
      {
        _tag: "required-capability",
        target: "self",
        capability: "db-sql",
      },
      {
        _tag: "required-module",
        target: {
          kind: "package",
          name: "domain",
        },
        moduleId: "domain-todo-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/TodoRepository.ts",
        contents: template(
          "./package-db-todo-repository/src/TodoRepository.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/migrations/0002_create_todos.ts",
        contents: template(
          "./package-db-todo-repository/src/migrations/0002_create_todos.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./TodoRepository",
        value: "./src/TodoRepository.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "@effect/sql-sqlite-node",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies",
        name: "@effect/sql-pg",
        value: EFFECT_VERSION,
      },
    ],
  },
  {
    id: "package-presence-service",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Presence Service",
    description:
      "Real-time presence tracking service with PubSub and client generation",
    visibility: "internal",
    supportedOn: [
      {
        _tag: "identity",
        identity: {
          kind: "package",
          name: "presence",
        },
      },
    ],
    dependencies: [
      {
        _tag: "required-module",
        target: {
          kind: "package",
          name: "domain",
        },
        moduleId: "domain-ws-contracts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/ClientGenerator.ts",
        contents: template(
          "./package-presence-service/src/services/ClientGenerator.ts",
        ),
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/services/PresenceService.ts",
        contents: template(
          "./package-presence-service/src/services/PresenceService.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./ClientGenerator",
        value: "./src/services/ClientGenerator.ts",
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "exports",
        name: "./PresenceService",
        value: "./src/services/PresenceService.ts",
      },
    ],
  },
]);

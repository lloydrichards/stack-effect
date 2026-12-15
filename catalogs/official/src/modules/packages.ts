import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";
import { database, workspaceGuide } from "../workspaceGuides";
import * as Domain from "./domain";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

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
  path: Catalog.targetPath("src/internal/MigrationTelemetry.ts"),
  contents: Catalog.template(
    "templates/package-db-sqlite/src/internal/MigrationTelemetry.ts",
  ),
  when: "telemetryEnabled",
} as const;

const SqliteGuide = Catalog.module(sqliteGuide.id, sqliteGuide.options);

const PostgresGuide = Catalog.module(postgresGuide.id, postgresGuide.options);

const Library = Catalog.module("package-library", {
  visibility: "internal",
  supportedRuntimes: ["bun", "node"],
  title: "Legacy Shared Package Publishing",
  description:
    "A small ESM library with compiled JavaScript and TypeScript declarations",
  on: [Targets.Package],
  contributions: [
    Catalog.copy(
      "templates/package-library/src/index.ts",
      Catalog.targetPath("src/index.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/package-library/tsconfig.build.json",
      Catalog.targetPath("tsconfig.build.json"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/package-library/scripts/clean.mjs",
      Catalog.targetPath("scripts/clean.mjs"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/package-library/scripts/example.mjs",
      Catalog.targetPath("scripts/example.mjs"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.copy(
      "templates/package-library/README.md",
      Catalog.targetPath("README.md"),
      {
        conflictOnModify: true,
      },
    ),
    pkg.export(".", "./dist/index.js"),
    pkg.script("build", "node scripts/clean.mjs && tsc -p tsconfig.build.json"),
    pkg.script("pack", "npm run build && npm pack"),
    pkg.script("dev", "tsc -p tsconfig.build.json --watch"),
    pkg.script("example", "npm run build && node scripts/example.mjs"),
  ],
  nextSteps: [
    "Library: run `npm run example` from {{stack:targetPath}} to try the greeting, edit src/index.ts, then run `npm run pack` from {{stack:targetPath}}. Choose an npm package name in package.json and a license before publishing; see {{stack:targetPath}}/README.md. Node and npm are required for packaging.",
  ],
});

const AiCore = Catalog.module("package-ai-core", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Model Setup (Anthropic)",
  description: "Anthropic language model configuration and workflow utilities",
  on: [Targets.AiPackage.named("ai")],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/package-ai-core/src/LanguageModel.ts",
      Catalog.targetPath("src/LanguageModel.ts"),
    ),
    Catalog.copy(
      "templates/package-ai-core/src/workflow/MailboxEvents.ts",
      Catalog.targetPath("src/workflow/MailboxEvents.ts"),
    ),
    pkg.dependency("@effect/ai-anthropic", EFFECT_VERSION),
    pkg.dependency("effect", EFFECT_VERSION),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.export("./LanguageModel", "./src/LanguageModel.ts"),
  ],
});

const AiToolkitThink = Catalog.module("package-ai-toolkit-think", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Think Toolkit",
  description:
    "A think tool for sharing a brief progress note or plan with the user",
  visibility: "internal",
  on: [Targets.AiPackage.named("ai")],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-think/src/toolkits/ThinkToolkit.ts",
      Catalog.targetPath("src/toolkits/ThinkToolkit.ts"),
    ),
    pkg.export("./ThinkToolkit", "./src/toolkits/ThinkToolkit.ts"),
  ],
});

export const AiToolkitDatetime = Catalog.module("package-ai-toolkit-datetime", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Date and Time Toolkit",
  description:
    "Timezone-aware date and time tool for time-sensitive agent behavior",
  visibility: "internal",
  on: [Targets.AiPackage.named("ai")],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-datetime/src/toolkits/DateTimeToolkit.ts",
      Catalog.targetPath("src/toolkits/DateTimeToolkit.ts"),
    ),
    pkg.export("./DateTimeToolkit", "./src/toolkits/DateTimeToolkit.ts"),
  ],
});

export const AiToolkitMath = Catalog.module("package-ai-toolkit-math", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Math Toolkit",
  description: "Deterministic arithmetic evaluator for safe math computation",
  visibility: "internal",
  on: [Targets.AiPackage.named("ai")],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-math/src/toolkits/MathToolkit.ts",
      Catalog.targetPath("src/toolkits/MathToolkit.ts"),
    ),
    pkg.export("./MathToolkit", "./src/toolkits/MathToolkit.ts"),
  ],
});

export const AiChatService = Catalog.module("package-ai-chat-service", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "AI Chat Service",
  description:
    "AI chat service with agentic loop for streaming tool-augmented conversations",
  on: [Targets.AiPackage.named("ai")],
  dependencies: [
    Catalog.requiresModule(Domain.ChatContracts, {
      on: Targets.Package.named("domain"),
    }),
    Catalog.requiresModule(AiCore, {
      on: Targets.AiPackage.named("ai"),
    }),
    Catalog.requiresModule(AiToolkitThink, {
      on: Targets.AiPackage.named("ai"),
    }),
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
    Catalog.copy(
      "templates/package-ai-chat-service/src/services/AiChatService.ts",
      Catalog.targetPath("src/services/AiChatService.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.export("./AiChatService", "./src/services/AiChatService.ts"),
  ],
});

const AiChatToolkitDatetime = Catalog.module(
  "package-ai-chat-toolkit-datetime",
  {
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Date and Time Tools for Chat",
    description: "Attach the shared date and time toolkit to the chat service",
    on: [Targets.AiPackage.named("ai")],
    dependencies: [
      Catalog.requiresModule(AiChatService, {
        on: Targets.AiPackage.named("ai"),
      }),
      Catalog.requiresModule(AiToolkitDatetime, {
        on: Targets.AiPackage.named("ai"),
      }),
    ],
    contributions: [
      {
        _tag: "ts-call-arg",
        path: Catalog.targetPath("src/services/AiChatService.ts"),
        targetVariable: "ChatToolkit",
        functionName: "Toolkit.merge",
        argument: "DateTimeToolkit",
        import: {
          moduleSpecifier: "../toolkits/DateTimeToolkit",
          namedImports: ["DateTimeToolkit"],
        },
      },
      Catalog.mergeLayer(Catalog.targetPath("src/services/AiChatService.ts"), {
        into: "ChatToolkitHandlers",
        from: "../toolkits/DateTimeToolkit",
        name: "DateTimeToolkitHandlers",
      }),
    ],
  },
);

const AiChatToolkitMath = Catalog.module("package-ai-chat-toolkit-math", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Math Tools for Chat",
  description:
    "Attach the shared deterministic math toolkit to the chat service",
  on: [Targets.AiPackage.named("ai")],
  dependencies: [
    Catalog.requiresModule(AiChatService, {
      on: Targets.AiPackage.named("ai"),
    }),
    Catalog.requiresModule(AiToolkitMath, {
      on: Targets.AiPackage.named("ai"),
    }),
  ],
  contributions: [
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/services/AiChatService.ts"),
      targetVariable: "ChatToolkit",
      functionName: "Toolkit.merge",
      argument: "MathToolkit",
      import: {
        moduleSpecifier: "../toolkits/MathToolkit",
        namedImports: ["MathToolkit"],
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("src/services/AiChatService.ts"), {
      into: "ChatToolkitHandlers",
      from: "../toolkits/MathToolkit",
      name: "MathToolkitHandlers",
    }),
  ],
});

const AiToolkitMemory = Catalog.module("package-ai-toolkit-memory", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Memory Tools for Chat",
  description: "In-memory key-value scratchpad for a chat",
  on: [Targets.AiPackage.named("ai")],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-memory/src/toolkits/MemoryToolkit.ts",
      Catalog.targetPath("src/toolkits/MemoryToolkit.ts"),
    ),
    pkg.export("./MemoryToolkit", "./src/toolkits/MemoryToolkit.ts"),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/services/AiChatService.ts"),
      targetVariable: "ChatToolkit",
      functionName: "Toolkit.merge",
      argument: "MemoryToolkit",
      import: {
        moduleSpecifier: "../toolkits/MemoryToolkit",
        namedImports: ["MemoryToolkit"],
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("src/services/AiChatService.ts"), {
      into: "ChatToolkitHandlers",
      from: "../toolkits/MemoryToolkit",
      name: "MemoryToolkitHandlers",
    }),
  ],
});

const AiToolkitPlan = Catalog.module("package-ai-toolkit-plan", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Planning Tools for Chat",
  description:
    "Structured task tracking that forces plan-before-act discipline",
  on: [Targets.AiPackage.named("ai")],
  contributions: [
    Catalog.copy(
      "templates/package-ai-toolkit-plan/src/toolkits/PlanToolkit.ts",
      Catalog.targetPath("src/toolkits/PlanToolkit.ts"),
    ),
    pkg.export("./PlanToolkit", "./src/toolkits/PlanToolkit.ts"),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/services/AiChatService.ts"),
      targetVariable: "ChatToolkit",
      functionName: "Toolkit.merge",
      argument: "PlanToolkit",
      import: {
        moduleSpecifier: "../toolkits/PlanToolkit",
        namedImports: ["PlanToolkit"],
      },
    },
    Catalog.mergeLayer(Catalog.targetPath("src/services/AiChatService.ts"), {
      into: "ChatToolkitHandlers",
      from: "../toolkits/PlanToolkit",
      name: "PlanToolkitHandlers",
    }),
  ],
});

const DbSqlite = Catalog.module("package-db-sqlite", {
  projectDatabase: {
    title: "SQLite",
    capability: "db-sql",
    target: {
      kind: "package-db",
      name: "db",
    },
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "SQLite Database",
  description: "Reusable Effect SQL SQLite package with migrations",
  provides: ["db-sql"],
  on: [Targets.DatabasePackage],
  dependencies: [sqliteGuide.dependency],
  contributions: [
    Catalog.envExample("DATABASE_FILE", {
      group: "Database",
    }),
    Catalog.envExample("MIGRATIONS_DIRECTORY", {
      group: "Database",
      comment: "Absolute path to the SQLite migrations directory.",
    }),
    ...Catalog.when(Catalog.User.runtime.is("deno"), [
      Catalog.copy(
        "templates/package-db-sqlite/src/DenoSqliteCompat.ts",
        Catalog.targetPath("src/DenoSqliteCompat.ts"),
      ),
    ]),
    Catalog.copy(
      "templates/package-db-sqlite/src/Database.ts",
      Catalog.targetPath("src/Database.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/src/RuntimePaths.ts",
      Catalog.targetPath("src/RuntimePaths.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/src/Migrations.ts",
      Catalog.targetPath("src/Migrations.ts"),
    ),
    migrationTelemetry,
    Catalog.copy(
      "templates/package-db-sqlite/src/HealthCheck.ts",
      Catalog.targetPath("src/HealthCheck.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/src/migrations/0001_create_db_health.ts",
      Catalog.targetPath("src/migrations/0001_create_db_health.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/migrate.ts",
      Catalog.targetPath("scripts/migrate.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/tsconfig.json",
      Catalog.targetPath("scripts/tsconfig.json"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/health.ts",
      Catalog.targetPath("scripts/health.ts"),
    ),
    pkg.dependency(
      "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/platform-deno{{stack:/if}}",
      EFFECT_VERSION,
    ),
    pkg.dependency(
      "{{stack:#if runtime=bun}}@effect/sql-sqlite-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/sql-sqlite-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/sql-sqlite-node{{stack:/if}}",
      EFFECT_VERSION,
    ),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("tsx", "^4.23.15"),
    ]),
    pkg.devDependency(
      "{{stack:#if runtime=node}}@types/node{{stack:/if}}{{stack:#if runtime=deno}}@types/node{{stack:/if}}",
      "^26.6.6",
    ),
    pkg.export("./Database", "./src/Database.ts"),
    pkg.export("./HealthCheck", "./src/HealthCheck.ts"),
    pkg.export("./Migrations", "./src/Migrations.ts"),
    pkg.script(
      "db:migrate",
      "{{stack:#if runtime=bun}}bun run scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-ffi scripts/migrate.ts{{stack:/if}}",
    ),
    pkg.script(
      "db:health",
      "{{stack:#if runtime=bun}}bun run scripts/health.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/health.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-ffi scripts/health.ts{{stack:/if}}",
    ),
  ],
  nextSteps: [
    "SQLite Database: Defaults use the nearest `stack.effect.json` above the deployed module. The default `packages/db` target uses `data/app.sqlite`. Named packages store the database at `data/<package-path>/app.sqlite`. Migrations live at `{{stack:targetPath}}/src/migrations`. Explicit `DATABASE_FILE` values, including relative paths and `:memory:`, are unchanged.",
    "SQLite deployment: Keep that project marker above the deployed module, or set absolute `DATABASE_FILE` and `MIGRATIONS_DIRECTORY` paths. Deploy runtime-loadable migration assets and their dependencies; relative `MIGRATIONS_DIRECTORY` values are rejected.",
  ],
});

const DbPostgres = Catalog.module("package-db-postgres", {
  projectDatabase: {
    title: "Postgres",
    capability: "db-sql",
    target: {
      kind: "package-db",
      name: "db",
    },
  },
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Postgres Database",
  description: "Reusable Effect SQL Postgres package with migrations",
  provides: ["db-sql"],
  on: [Targets.DatabasePackage],
  dependencies: [postgresGuide.dependency],
  contributions: [
    Catalog.copy(
      "templates/package-db-postgres/src/Database.ts",
      Catalog.targetPath("src/Database.ts"),
    ),
    Catalog.copy(
      "templates/package-db-postgres/src/Migrations.ts",
      Catalog.targetPath("src/Migrations.ts"),
    ),
    migrationTelemetry,
    Catalog.copy(
      "templates/package-db-sqlite/src/HealthCheck.ts",
      Catalog.targetPath("src/HealthCheck.ts"),
    ),
    Catalog.copy(
      "templates/package-db-postgres/src/migrations/0001_create_db_health.ts",
      Catalog.targetPath("src/migrations/0001_create_db_health.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/migrate.ts",
      Catalog.targetPath("scripts/migrate.ts"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/tsconfig.json",
      Catalog.targetPath("scripts/tsconfig.json"),
    ),
    Catalog.copy(
      "templates/package-db-sqlite/scripts/health.ts",
      Catalog.targetPath("scripts/health.ts"),
    ),
    Catalog.envExample("DATABASE_URL", {
      group: "Database",
      value: "postgres://stack_effect:stack_effect@localhost:5432/stack_effect",
    }),
    Catalog.envExample("DATABASE_MAX_CONNECTIONS", {
      group: "Database",
      value: "10",
    }),
    Catalog.envExample("POSTGRES_PORT", {
      group: "Database",
      value: "5432",
    }),
    Catalog.envExample("COMPOSE_PROJECT_NAME", {
      group: "Database",
      comment: "Use a distinct Compose project name for each local database.",
    }),
    Catalog.copy(
      "templates/package-db-postgres/docker-compose.yml",
      Catalog.targetPath("docker-compose.yml"),
    ),
    pkg.dependency(
      "{{stack:#if runtime=bun}}@effect/platform-bun{{stack:/if}}{{stack:#if runtime=node}}@effect/platform-node{{stack:/if}}{{stack:#if runtime=deno}}@effect/platform-deno{{stack:/if}}",
      EFFECT_VERSION,
    ),
    pkg.dependency("@effect/sql-pg", EFFECT_VERSION),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("tsx", "^4.23.15"),
    ]),
    ...Catalog.when(Catalog.User.runtime.is("node"), [
      pkg.devDependency("@types/node", "^24.0.0"),
    ]),
    pkg.export("./Database", "./src/Database.ts"),
    pkg.export("./HealthCheck", "./src/HealthCheck.ts"),
    pkg.export("./Migrations", "./src/Migrations.ts"),
    pkg.script(
      "db:migrate",
      "{{stack:#if runtime=bun}}bun run scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/migrate.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-net scripts/migrate.ts{{stack:/if}}",
    ),
    pkg.script(
      "db:health",
      "{{stack:#if runtime=bun}}bun run scripts/health.ts{{stack:/if}}{{stack:#if runtime=node}}node --env-file-if-exists=.env --import tsx scripts/health.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --env-file=.env --allow-env --allow-read --allow-write --allow-net scripts/health.ts{{stack:/if}}",
    ),
  ],
  nextSteps: [
    "Postgres Database: Copy `{{stack:targetPath}}/.env.example` to `{{stack:targetPath}}/.env`, update the connection settings if needed, then start Postgres with `docker compose --env-file {{stack:targetPath}}/.env -f {{stack:targetPath}}/docker-compose.yml up -d` before running database scripts.",
  ],
});

export const DbTodoRepository = Catalog.module("package-db-todo-repository", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Todo Repository",
  description: "Persistent Todo CRUD repository over the selected SQL database",
  on: [Targets.DatabasePackage],
  dependencies: [
    {
      _tag: "required-capability",
      target: "self",
      capability: "db-sql",
    },
    Catalog.requiresModule(Domain.TodoContracts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/package-db-todo-repository/src/TodoRepository.ts",
      Catalog.targetPath("src/TodoRepository.ts"),
    ),
    Catalog.copy(
      "templates/package-db-todo-repository/src/migrations/0002_create_todos.ts",
      Catalog.targetPath("src/migrations/0002_create_todos.ts"),
    ),
    pkg.export("./TodoRepository", "./src/TodoRepository.ts"),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.devDependency("@effect/sql-sqlite-node", EFFECT_VERSION),
    pkg.devDependency("@effect/sql-pg", EFFECT_VERSION),
  ],
});

export const PresenceService = Catalog.module("package-presence-service", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Presence Service",
  description:
    "Real-time presence tracking service with PubSub and client generation",
  visibility: "internal",
  on: [Targets.Package.named("presence")],
  dependencies: [
    Catalog.requiresModule(Domain.WsContracts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/package-presence-service/src/services/ClientGenerator.ts",
      Catalog.targetPath("src/services/ClientGenerator.ts"),
    ),
    Catalog.copy(
      "templates/package-presence-service/src/services/PresenceService.ts",
      Catalog.targetPath("src/services/PresenceService.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    pkg.dependency("effect", EFFECT_VERSION),
    pkg.export("./ClientGenerator", "./src/services/ClientGenerator.ts"),
    pkg.export("./PresenceService", "./src/services/PresenceService.ts"),
  ],
});

export const packageModules = Effect.gen(function* () {
  yield* SqliteGuide;
  yield* PostgresGuide;
  yield* Library;
  yield* AiCore;
  yield* AiToolkitThink;
  yield* AiToolkitDatetime;
  yield* AiToolkitMath;
  yield* AiChatToolkitDatetime;
  yield* AiChatToolkitMath;
  yield* AiToolkitMemory;
  yield* AiToolkitPlan;
  yield* AiChatService;
  yield* DbSqlite;
  yield* DbPostgres;
  yield* DbTodoRepository;
  yield* PresenceService;
});

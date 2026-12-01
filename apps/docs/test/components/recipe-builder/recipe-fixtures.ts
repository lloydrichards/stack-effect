import { Schema } from "effect";
import type {
  RecipeBuilderFormValues,
  TargetInstance,
} from "../../../app/components/recipe-builder/form";
import {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../app/workers/recipe-builder/domain";

const makeCatalogModule = Schema.decodeUnknownSync(CatalogModule);

const configTypescriptViteModuleFixture = makeCatalogModule({
  id: "config-typescript-vite",
  title: "Config TypeScript Vite",
  description: "Vite TypeScript preset for client applications",
  visibility: "internal",
  dependencies: [],
  implies: [],
  children: [],
});

const queueModuleFixture = makeCatalogModule({
  id: "cli-persisted-queue",
  title: "Persisted Queue",
  description: "Enqueue and consume jobs",
  visibility: "public",
  supportedRuntimes: ["bun"],
  source: "labs",
  dependencies: [],
  implies: [],
  children: [],
});

const workerModuleFixture = makeCatalogModule({
  id: "client-react-web-worker",
  title: "Web Worker RPC",
  description: "Run an Effect RPC client in a worker",
  visibility: "public",
  source: "labs",
  dependencies: [],
  implies: [],
  children: [],
});

const domainApiModuleFixture = makeCatalogModule({
  id: "domain-api-contracts",
  title: "HTTP API Contracts",
  description: "Shared domain schemas and HTTP API definitions",
  visibility: "internal",
  dependencies: [],
  implies: [],
  children: [],
});

const serverHttpModuleFixture = makeCatalogModule({
  id: "server-http-api",
  title: "HTTP API Endpoints",
  description: "REST API endpoints with Effect HTTP",
  visibility: "public",
  dependencies: [
    {
      _tag: "required-module",
      target: { kind: "package", name: "domain" },
      moduleId: "domain-api-contracts",
    },
  ],
  implies: [],
  children: [],
});

export const clientModuleFixture = makeCatalogModule({
  id: "client-react-http-api",
  title: "HTTP API Client",
  description: "REST API client with Effect Atom and typed HttpApiClient",
  visibility: "public",
  dependencies: [
    {
      _tag: "required-module",
      target: { kind: "package", name: "domain" },
      moduleId: "domain-api-contracts",
    },
  ],
  implies: [{ targetKind: "server", moduleId: "server-http-api" }],
  children: [],
});

const todoRepositoryModuleFixture = makeCatalogModule({
  id: "package-db-todo-repository",
  title: "Todo Repository",
  description: "Persistent Todo CRUD repository over the selected SQL database",
  visibility: "internal",
  dependencies: [
    {
      _tag: "required-capability",
      target: { kind: "package-db", name: "db" },
      capability: "db-sql",
    },
  ],
  implies: [],
  children: [],
});

const sqliteModuleFixture = makeCatalogModule({
  id: "package-db-sqlite",
  provides: ["db-sql"],
  title: "SQLite Database",
  description: "Reusable Effect SQL SQLite package with migrations",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

const postgresModuleFixture = makeCatalogModule({
  id: "package-db-postgres",
  provides: ["db-sql"],
  title: "Postgres Database",
  description: "Reusable Effect SQL Postgres package with migrations",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

const serverTodoModuleFixture = makeCatalogModule({
  id: "server-http-api-todos",
  title: "Todo Endpoints (HTTP API)",
  description: "Persistent Todo CRUD endpoints over Effect HTTP API",
  visibility: "internal",
  dependencies: [
    {
      _tag: "required-module",
      target: { kind: "package-db", name: "db" },
      moduleId: todoRepositoryModuleFixture.id,
    },
  ],
  implies: [],
  children: [],
});

const clientTodoModuleFixture = makeCatalogModule({
  id: "client-react-http-api-todos",
  title: "Todo List",
  description: "Persistent Todo CRUD card backed by the typed HTTP API",
  visibility: "public",
  dependencies: [],
  implies: [{ targetKind: "server", moduleId: serverTodoModuleFixture.id }],
  children: [],
});

export const clientTargetFixture: TargetInstance = {
  id: "client-1",
  kind: "client-react",
  name: "web",
  modules: ["config-typescript-vite"],
};

export const serverTargetFixture: TargetInstance = {
  id: "server-1",
  kind: "server",
  name: "api",
  modules: ["server-http-api"],
};

export const recipeCatalogFixture = Schema.decodeUnknownSync(
  RecipeBuilderCatalog,
)({
  sources: [
    {
      name: "official",
      sourceUrl: "https://docs.example.test/registry/v1/catalog.json",
      requires: [],
      freshness: "current",
    },
  ],
  targets: [
    {
      kind: "cli",
      title: "CLI",
      description: "A command line application",
      defaultName: "jobs",
      supportedRuntimes: ["bun", "node", "deno"],
      requiredModules: [],
    },
    {
      kind: "client-react",
      title: "React Client",
      description: "A frontend application built with React",
      defaultName: "web",
      requiredModules: ["config-typescript-vite"],
    },
    {
      kind: "server",
      title: "Server",
      description: "A backend application, such as an API server",
      defaultName: "api",
      requiredModules: ["server-http-api"],
    },
    {
      kind: "server-mcp",
      title: "MCP Server",
      description: "A Model Context Protocol server",
      defaultName: "",
      requiredModules: [],
    },
  ],
  targetModules: [
    {
      owner: { kind: "cli", name: "jobs" },
      modules: [queueModuleFixture],
    },
    {
      owner: { kind: "client-react", name: "web" },
      modules: [
        configTypescriptViteModuleFixture,
        clientModuleFixture,
        clientTodoModuleFixture,
        workerModuleFixture,
      ],
    },
    {
      owner: { kind: "server", name: "api" },
      modules: [serverHttpModuleFixture, serverTodoModuleFixture],
    },
    {
      owner: { kind: "package", name: "domain" },
      modules: [domainApiModuleFixture],
    },
    {
      owner: { kind: "package-db", name: "db" },
      modules: [
        sqliteModuleFixture,
        postgresModuleFixture,
        todoRepositoryModuleFixture,
      ],
    },
    {
      owner: { kind: "server-mcp", name: "" },
      modules: [],
    },
  ],
  configuration: {
    databases: [
      {
        title: "SQLite",
        capability: "db-sql",
        moduleId: "package-db-sqlite",
        target: { kind: "package-db", name: "db" },
        supportedRuntimes: ["bun", "node", "deno"],
      },
      {
        title: "Postgres",
        capability: "db-sql",
        moduleId: "package-db-postgres",
        target: { kind: "package-db", name: "db" },
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
    git: [
      {
        id: "workspace-devenv-git",
        value: "workspace-devenv-git",
        title: "Git",
        description: "Initialize a Git repository",
        dependencies: [],
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
    typescript: ["6", "7"].map((value) => ({
      id: `workspace-typescript-${value}`,
      value,
      title: `TypeScript ${value}`,
      description: "TypeScript",
      dependencies: [],
      supportedRuntimes: ["bun", "node", "deno"],
    })),
    presets: [
      {
        id: "workspace-alchemy-cafe",
        title: "CAFE Starter",
        description: "Foldkit Website and Effect API Worker",
        dependencies: [],
        value: "workspace-alchemy-cafe",
        supportedRuntimes: ["bun", "node"],
      },
    ],
    monorepo: [
      {
        id: "workspace-monorepo-turbo",
        title: "Turborepo",
        description: "Monorepo build orchestration with caching",
        dependencies: [],
        value: "turbo",
        supportedRuntimes: ["bun", "node"],
      },
    ],
    lint: [
      {
        id: "workspace-quality-biome-lint",
        title: "Biome",
        description: "Fast linter with recommended defaults",
        dependencies: [],
        value: "biome",
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
    format: [
      {
        id: "workspace-quality-biome-format",
        title: "Biome",
        description: "Fast formatter with recommended defaults",
        dependencies: [],
        value: "biome",
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
    test: [
      {
        id: "workspace-test-vitest",
        title: "Vitest",
        description: "Unit and integration testing framework",
        dependencies: [],
        value: "vitest",
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
    devenv: [
      {
        id: "workspace-devenv-husky",
        title: "Husky + lint-staged",
        description: "Run staged-file format and lint tasks before each commit",
        dependencies: [
          {
            _tag: "required-module",
            target: "self",
            moduleId: "workspace-devenv-git",
          },
        ],
        value: "workspace-devenv-husky",
        supportedRuntimes: ["bun", "node", "deno"],
      },
    ],
  },
});

export const fullStackRecipeFixture: RecipeBuilderFormValues = {
  config: {
    name: "full-stack-app",
    runtime: { _tag: "bun" },
    typescript: "6",
    monorepo: "turbo",
    lint: "biome",
    format: "biome",
    test: "vitest",
  },
  gitEnabled: true,
  developerExperienceModules: [],
  targets: [
    {
      ...clientTargetFixture,
      modules: ["config-typescript-vite", "client-react-http-api"],
    },
    {
      id: "implied-server-1",
      kind: "server",
      name: "api",
      modules: ["server-http-api"],
      requirements: [
        {
          sourceTargetId: "client-1",
          sourceModuleId: "client-react-http-api",
          moduleId: "server-http-api",
          addedModule: true,
        },
      ],
      addedByDependency: true,
    },
  ],
  supportSelections: [],
};

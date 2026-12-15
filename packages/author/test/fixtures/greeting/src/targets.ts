import * as Catalog from "@stack-effect/author";

export const Workspace = Catalog.target({
  kind: "workspace",
  title: "Workspace",
  description: "The repository root",
  visibility: "internal",
  requiredModules: [],
  supportedRuntimes: Catalog.allRuntimes,
  contributions: [
    Catalog.file(
      "package.json",
      '{"name":"{{stack:projectName}}","private":true,"workspaces":["apps/*"]}\n',
    ),
  ],
});

export const App = Catalog.target({
  kind: "app",
  title: "App",
  description: "An application with a greeting",
  requiredModules: [],
  supportedRuntimes: Catalog.allRuntimes,
  contributions: [
    Catalog.file(
      Catalog.targetPath("package.json"),
      '{"name":"{{stack:packageName}}","private":true,"type":"module"}\n',
    ),
  ],
});

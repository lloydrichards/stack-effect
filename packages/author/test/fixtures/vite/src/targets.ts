import * as Catalog from "@stack-effect/author";

export const React = Catalog.target({
  kind: "client-react",
  title: "React Client",
  description: "React Client",
  supportedRuntimes: Catalog.allRuntimes,
  requiredModules: ["config-typescript-vite"],
});

export const Foldkit = Catalog.target({
  kind: "client-foldkit",
  title: "Foldkit Client",
  description: "Foldkit Client",
  supportedRuntimes: Catalog.allRuntimes,
  requiredModules: ["config-typescript-vite"],
});

export const Docs = Catalog.target({
  kind: "docs",
  title: "Documentation Site",
  description: "Documentation Site",
  supportedRuntimes: ["bun"],
  requiredModules: ["config-typescript-vite"],
});

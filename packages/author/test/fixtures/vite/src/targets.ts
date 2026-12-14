import * as Catalog from "@stack-effect/author";

const frontend = (
  kind: string,
  title: string,
  supportedRuntimes: ReadonlyArray<"bun" | "node" | "deno"> = [
    "bun",
    "node",
    "deno",
  ],
) =>
  Catalog.target({
    kind,
    title,
    description: title,
    supportedRuntimes,
    requiredModules: ["config-typescript-vite"],
  });

export const React = frontend("client-react", "React Client");
export const Foldkit = frontend("client-foldkit", "Foldkit Client");
export const Docs = frontend("docs", "Documentation Site", ["bun"]);

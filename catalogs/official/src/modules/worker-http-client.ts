import { defineModules } from "@repo/authoring/Define";
import { clientModules } from "./client";
import { clientFoldkitModules } from "./client-foldkit";

export const workerHttpClientModules = defineModules(
  import.meta.url,
  [...clientModules.definitions, ...clientFoldkitModules.definitions].flatMap(
    (module) => {
      if (
        module.id !== "client-react-http-api" &&
        module.id !== "client-foldkit-http-api"
      ) {
        return [];
      }

      return [
        {
          ...module,
          id: `${module.id}-worker`,
          title: "HTTP API Client (Cloudflare Worker)",
          description: "Effect HTTP API client for a Cloudflare Worker",
          implies: [
            {
              targetKind: "cloudflare-worker",
              moduleId: "cloudflare-worker-http",
            },
          ],
          supportedRuntimes: ["bun", "node"],
          conflictsWith:
            module.id === "client-react-http-api"
              ? [module.id, "client-react-http-api-todos"]
              : [module.id],
        },
      ];
    },
  ),
);

import {
  defineModules,
  defineTargets,
  envExample,
} from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";

const template = templates(new URL("../templates/", import.meta.url));
const kind = "client-effect-ui";
const runtimes = ["bun", "node"] as const;

const effectUiApis = workspaceEffectApis(
  "client-effect-ui-default",
  "Effect UI Base APIs",
  [
    "effect/ui/Route",
    "effect/ui/Router",
    "effect/ui/html/BrowserRouter",
    "effect/ui/html/Html",
    "effect/ui/html/HtmlHydrate",
    "effect/ui/html/HtmlServerHttp",
    "effect/ui/html/HtmlServerVite",
  ],
);

const helloEffectApis = workspaceEffectApis(
  "client-effect-ui-http-api",
  "Effect UI Hello APIs",
  [
    "effect/http/HttpClientError",
    "effect/ui/Command",
    "effect/ui/Component",
    "effect/ui/Mount",
    "effect/ui/UiSchema",
  ],
);

export const effectUiTarget = defineTargets(import.meta.url, [
  {
    kind,
    title: "Effect UI Client",
    description: "A server-rendered Effect UI application with Vite",
    placement: { root: "apps", defaultDirectory: "effect-ui" },
    defaultName: "",
    requiredModules: ["client-effect-ui-default"],
    supportedRuntimes: runtimes,
    contributions: [
      ...[
        "README.md",
        "index.html",
        "package.json",
        "tsconfig.json",
        "vite.config.ts",
        "src/app.ts",
        "src/client.ts",
        "src/server.ts",
        "src/styles.css",
      ].map((file) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${file}`,
        contents: template(`./client-effect-ui/${file}`),
        conflictOnModify: file === "README.md" || file === "tsconfig.json",
      })),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      ...["@tailwindcss/vite", "tailwindcss"].map((name) => ({
        _tag: "pkg-json-entry" as const,
        path: "{{stack:targetPath}}/package.json",
        field: "devDependencies" as const,
        name,
        value: "^4.3.5",
      })),
    ],
    nextSteps: [
      "Effect UI Client: run `{{stack:runCommand}} dev` from `{{stack:targetPath}}` and open http://localhost:5175.",
    ],
  },
]);

export const effectUiModules = defineModules(import.meta.url, [
  effectUiApis.module,
  helloEffectApis.module,

  {
    id: "client-effect-ui-default",
    title: "Effect UI Setup",
    description: "Enable the Effect UI APIs used by the base client",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind }],
    supportedRuntimes: runtimes,
    dependencies: [effectUiApis.dependency],
    contributions: [],
  },
  {
    id: "client-effect-ui-http-api",
    title: "HTTP API Client",
    provides: ["client-http-api"],
    description: "Call the Hello endpoint from an Effect UI command",
    supportedOn: [{ _tag: "kind", kind }],
    supportedRuntimes: runtimes,
    dependencies: [
      helloEffectApis.dependency,
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-api-contracts",
      },
    ],
    implies: [{ targetKind: "server", moduleId: "server-http-api" }],
    contributions: [
      envExample(
        "VITE_SERVER_URL",
        "Public base URL of the API server.",
        "http://localhost:9000",
      ),
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/hello.ts",
        contents: template("./client-effect-ui-http-api/src/hello.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/app.ts",
        targetVariable: "App",
        functionName: "h.main",
        argument: "HelloPanel(h, {})",
        import: { moduleSpecifier: "./hello", namedImports: ["HelloPanel"] },
      },
    ],
    nextSteps: [
      "See `{{stack:targetPath}}/README.md` to connect the Effect UI client to a local or existing Hello API.",
    ],
  },
]);

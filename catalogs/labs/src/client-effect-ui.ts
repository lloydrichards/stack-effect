import { EFFECT_VERSION } from "@repo/catalog-official/dependencies";
import { workspaceEffectApis } from "@repo/catalog-official/workspace-effect-apis";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

const Official = Catalog.external("official");
const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));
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
  Official.target("workspace"),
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
  Official.target("workspace"),
);

export const EffectUi = Catalog.target({
  kind: "client-effect-ui",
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
    ].map((file) =>
      Catalog.copy(
        `templates/client-effect-ui/${file}`,
        Catalog.targetPath(file),
        { conflictOnModify: file === "README.md" || file === "tsconfig.json" },
      ),
    ),
    pkg.dependency("effect", EFFECT_VERSION),
    ...["@tailwindcss/vite", "tailwindcss"].map((name) =>
      pkg.devDependency(name, "^4.3.5"),
    ),
  ],
  nextSteps: [
    "Effect UI Client: run `{{stack:runCommand}} dev` from `{{stack:targetPath}}` and open http://localhost:5175.",
  ],
});

const EffectUiApis = Catalog.module(effectUiApis.id, effectUiApis.options);

const HelloEffectApis = Catalog.module(
  helloEffectApis.id,
  helloEffectApis.options,
);

const DefaultEffectUi = Catalog.module("client-effect-ui-default", {
  title: "Effect UI Setup",
  description: "Enable the Effect UI APIs used by the base client",
  visibility: "internal",
  on: [EffectUi],
  supportedRuntimes: runtimes,
  dependencies: [effectUiApis.dependency],
});

const EffectUiHttpApi = Catalog.module("client-effect-ui-http-api", {
  title: "HTTP API Client",
  provides: ["client-http-api"],
  description: "Call the Hello endpoint from an Effect UI command",
  on: [EffectUi],
  supportedRuntimes: runtimes,
  dependencies: [
    helloEffectApis.dependency,
    Catalog.requiresModule(Official.module("domain-api-contracts"), {
      on: Official.target("package").named("domain"),
    }),
  ],
  implies: [{ targetKind: "server", moduleId: "server-http-api" }],
  contributions: [
    Catalog.envExample("VITE_SERVER_URL", {
      group: "Client",
      value: "http://localhost:9000",
    }),
    Catalog.copy(
      "templates/client-effect-ui-http-api/src/hello.ts",
      Catalog.targetPath("src/hello.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/app.ts"),
      targetVariable: "App",
      functionName: "h.main",
      argument: "HelloPanel(h, {})",
      import: { moduleSpecifier: "./hello", namedImports: ["HelloPanel"] },
    },
  ],
  nextSteps: [
    "See `{{stack:targetPath}}/README.md` to connect the Effect UI client to a local or existing Hello API.",
  ],
});

export const effectUiModules = Effect.gen(function* () {
  yield* EffectUiApis;
  yield* HelloEffectApis;
  yield* DefaultEffectUi;
  yield* EffectUiHttpApi;
});

import { join } from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { chromium } from "playwright";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

const apiUrl = "http://hello-api.test";
const clientOrigin = "http://effect-ui.test";
const tailwindPackages = new Set(["@tailwindcss/vite", "tailwindcss"]);

const PackageJson = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      devDependencies: Schema.Record(Schema.String, Schema.String),
    }),
    [Schema.Record(Schema.String, Schema.Json)],
  ),
);

const expectHelloPanelRenders = async (
  dist: string,
  base: string,
  entry: string,
) => {
  const { promise: loadScript, resolve: releaseScript } =
    Promise.withResolvers<void>();

  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });

    await page.route(`${clientOrigin}${base}**`, async (route) => {
      const path = new URL(route.request().url()).pathname.slice(base.length);

      if (path.endsWith(".js")) await loadScript;

      await route.fulfill({ path: join(dist, path || "index.html") });
    });
    await page.route(`${apiUrl}/hello`, (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": clientOrigin },
        json: { message: "Hello from the API" },
      }),
    );

    await page.goto(`${clientOrigin}${base}${entry}`, { waitUntil: "commit" });
    const send = page.getByRole("button", { name: "Send request" });
    const prerenderedButton = await send.elementHandle({ timeout: 5_000 });
    assert.isTrue(
      await send.isDisabled(),
      "Send stays disabled before hydration",
    );

    await expect
      .poll(
        () =>
          page.evaluate(`({
            colorScheme: getComputedStyle(document.documentElement).colorScheme,
            headingSize: getComputedStyle(document.querySelector("main h1")).fontSize,
            panelBorder: getComputedStyle(document.querySelector("main section")).borderTopWidth,
            panelLayout: getComputedStyle(document.querySelector("main section > div")).display,
            buttonOpacity: getComputedStyle(document.querySelector("main button")).opacity,
          })`),
        { timeout: 5_000 },
      )
      .toEqual({
        colorScheme: "light dark",
        headingSize: "56px",
        panelBorder: "1px",
        panelLayout: "flex",
        buttonOpacity: "0.65",
      });

    releaseScript();
    await page.waitForURL(`${clientOrigin}${base}`, { timeout: 5_000 });
    await send.click({ timeout: 5_000 });
    await page
      .getByRole("status")
      .filter({ hasText: "Hello from the API" })
      .waitFor({ timeout: 5_000 });
    assert.isTrue(
      await send.evaluate((node, before) => node === before, prerenderedButton),
    );
  } finally {
    releaseScript();
    await browser.close();
  }
};

layer(CLI.layer)("generated Effect UI client", (it) => {
  it.effect(
    "styles the Hello panel before hydration for new and existing clients",
    () =>
      Effect.gen(function* () {
        const cli = yield* CLI;
        const fs = yield* FileSystem.FileSystem;

        for (const scenario of [
          {
            project: "effect-ui-fresh",
            target: "client-effect-ui/web:client-effect-ui-http-api",
            base: "/",
            entry: "",
          },
          {
            project: "effect-ui-add",
            target: "client-effect-ui/web",
            base: "/demo/",
            entry: "index.html",
          },
        ]) {
          const created = yield* cli.run(
            "create",
            scenario.project,
            ...labsCatalogArgs,
            "--root",
            cli.workdir,
            "--target",
            scenario.target,
            "--target",
            "server/api:server-http-api",
            "--yes",
            "--no-git",
          );

          assert.equal(created.exitCode, 0, created.stdout + created.stderr);

          yield* cli.withinProject(scenario.project, function* (project) {
            const isExisting = scenario.project === "effect-ui-add";
            const heading = isExisting ? "My Effect UI" : "Effect UI";
            const manifestPath = "apps/web/package.json";

            const readManifest = fs
              .readFileString(project.dir + "/" + manifestPath)
              .pipe(
                Effect.flatMap(Schema.decodeEffect(PackageJson)),
                Effect.orDie,
              );

            if (isExisting) {
              yield* project.expectFileNotExists("apps/web/src/hello.ts");

              const appPath = "apps/web/src/app.ts";

              const app = yield* fs
                .readFileString(join(project.dir, appPath))
                .pipe(Effect.orDie);

              yield* project.writeFile(
                appPath,
                app.replace(
                  '.children("Effect UI")',
                  '.children("My Effect UI")',
                ),
              );

              const manifest = yield* readManifest;

              const devDependencies = Object.fromEntries(
                Object.entries(manifest.devDependencies).filter(
                  ([name]) => !tailwindPackages.has(name),
                ),
              );

              const olderManifest = yield* Schema.encodeEffect(PackageJson)({
                ...manifest,
                devDependencies,
              }).pipe(Effect.orDie);

              yield* project.writeFile(manifestPath, olderManifest);

              const added = yield* cli.run(
                "add",
                "--root",
                project.dir,
                "--target",
                "client-effect-ui/web:client-effect-ui-http-api",
                "--yes",
                "--trust",
              );

              assert.equal(added.exitCode, 0, added.stdout + added.stderr);
            }

            const manifest = yield* readManifest;
            assert.includeMembers(Object.keys(manifest.devDependencies), [
              ...tailwindPackages,
            ]);

            yield* project.expectTypeCheckPasses();

            const diagnostics = yield* project.exec(
              "./node_modules/.bin/effect-tsgo",
              "diagnostics",
              "--project",
              "apps/web/tsconfig.json",
              "--format",
              "text",
            );

            const output = `${diagnostics.stdout}\n${diagnostics.stderr}`;

            assert.equal(diagnostics.exitCode, 0, output);
            assert.notMatch(output, /unstableApiUsage/);

            yield* project.expectCommandSucceeds(
              "prerender the client without an API server",
              `VITE_SERVER_URL=${apiUrl}`,
              "bun",
              "run",
              "--cwd",
              "apps/web",
              "build",
              "--base",
              scenario.base,
            );
            yield* project.expectFileContaining(
              "apps/web/dist/index.html",
              heading,
            );
            yield* project.expectFileContaining(
              "apps/web/dist/index.html",
              'id="state"',
            );
            yield* Effect.promise(() =>
              expectHelloPanelRenders(
                join(project.dir, "apps/web/dist"),
                scenario.base,
                scenario.entry,
              ),
            );
          });
        }
      }).pipe(Effect.provide(NodeServices.layer)),
    { timeout: 120_000 },
  );
});

import { join } from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { chromium } from "playwright";
import { labsCatalogArgs } from "./fixtures/labs-source";
import { CLI } from "./harness";

const apiUrl = "http://hello-api.test";
const clientOrigin = "http://effect-ui.test";

const expectHelloPanelHydrates = async (
  dist: string,
  base: string,
  entry: string,
) => {
  const { promise: loadScript, resolve: releaseScript } =
    Promise.withResolvers<void>();

  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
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
    "prerenders and hydrates the Hello panel for new and existing clients",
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
            let heading = "Effect UI";

            if (scenario.project === "effect-ui-add") {
              yield* project.expectFileNotExists("apps/web/src/hello.ts");

              const app = project.dir + "/apps/web/src/app.ts";
              const original = yield* fs.readFileString(app).pipe(Effect.orDie);

              heading = "My Effect UI";
              yield* project.writeFile(
                "apps/web/src/app.ts",
                original.replace('h.h1("Effect UI")', 'h.h1("My Effect UI")'),
              );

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
              expectHelloPanelHydrates(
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

import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import * as Catalog from "@stack-effect/author";
import {
  OfficialCatalogUnavailable,
  external,
  loadOfficialCatalog,
} from "@stack-effect/author/Official";
import { Effect, Layer, Predicate, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { build, target } from "./fixtures/catalog";
import { Server, official } from "./fixtures/official";

const pinnedUrl = "https://official.test/releases/0.14.0/catalog.json";

const serving = (response: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          request.method === "GET" && url.href === pinnedUrl
            ? response()
            : new Response(null, { status: 404 }),
        ),
      ),
    ),
  );

describe("loadOfficialCatalog", () => {
  it.effect(
    "loads the published targets and modules from the pinned URL",
    Effect.fnUntraced(
      function* () {
        const document = yield* loadOfficialCatalog(pinnedUrl);
        assert.deepEqual(document, official);
      },
      Effect.provide(serving(() => Response.json(official))),
    ),
  );

  it.effect(
    "should name the URL when the official catalog responds with an error status",
    Effect.fnUntraced(
      function* () {
        const error = yield* Effect.flip(loadOfficialCatalog(pinnedUrl));

        assert.strictEqual(error._tag, "OfficialCatalogUnavailable");
        assert.include(error.message, pinnedUrl);
      },
      Effect.provide(serving(() => new Response("", { status: 503 }))),
    ),
  );

  it("should construct the unavailable error from a URL and message alone", () => {
    const error = new OfficialCatalogUnavailable({
      url: pinnedUrl,
      message: "offline",
    });

    assert.strictEqual(error.message, "offline");
    assert.isUndefined(error.cause);
  });

  it.effect(
    "should fail as unavailable when the official catalog serves an invalid document",
    Effect.fnUntraced(
      function* () {
        const error = yield* Effect.flip(loadOfficialCatalog(pinnedUrl));

        assert.strictEqual(error._tag, "OfficialCatalogUnavailable");
        assert.strictEqual(error.url, pinnedUrl);
        assert.strictEqual(
          error.message,
          `Could not load the official catalog from ${pinnedUrl}`,
        );
        assert.instanceOf(error.cause, Error);
      },
      Effect.provide(
        serving(() =>
          Response.json({
            formatVersion: 1,
            catalogId: "stack-effect-official",
          }),
        ),
      ),
    ),
  );
});

layer(NodeServices.layer)("Official references", (it) => {
  it.effect(
    "leaves a supplied Official loader unused for a bare target ID",
    Effect.fnUntraced(function* () {
      const reads = yield* Ref.make(0);
      const load = Ref.update(reads, (n) => n + 1).pipe(Effect.as(official));

      const plugin = Catalog.module("plugin", {
        title: "Plugin",
        description: "Server plugin",
        on: ["server"],
      });

      const error = yield* Effect.flip(build(plugin, { official: load }));

      assert.include(error.message, "server");
      assert.equal(yield* Ref.get(reads), 0);
    }),
  );

  it.effect.each([
    { form: "imported", ids: ["base", "plugin"] },
    { form: "explicit", ids: ["base", "extra"] },
    { form: "both with requires", ids: ["base", "extra", "plugin"] },
  ])(
    "resolves $form references using one supplied Official document",
    Effect.fnUntraced(function* ({ form, ids }) {
      const reads = yield* Ref.make(0);
      const load = Ref.update(reads, (n) => n + 1).pipe(Effect.as(official));

      const declarations = Effect.gen(function* () {
        yield* Catalog.module("base", {
          title: "Base",
          description: "Uses the linked server kind",
          on: ["server"],
        });

        if (form !== "explicit") {
          yield* Catalog.module("plugin", {
            title: "Plugin",
            description: "Uses an imported target",
            on: [Server],
          });
        }

        if (form !== "imported") {
          yield* Catalog.module("extra", {
            title: "Extra",
            description: "Uses an explicit reference",
            on: [external("official").target("server")],
          });
        }
      });

      const { document } = yield* build(
        declarations,
        form === "both with requires"
          ? { requires: ["official"], official: load }
          : { official: load },
      );

      assert.equal(yield* Ref.get(reads), 1);
      assert.deepEqual(document.requires, ["official"]);
      assert.isEmpty(document.targets);
      assert.deepEqual<ReadonlyArray<string>>(
        document.modules.map((m) => m.id),
        ids,
      );
    }),
  );
  it.effect(
    "links a legacy-only entry with requires and keeps Official definitions out of the extension",
    Effect.fnUntraced(function* () {
      const group = Catalog.defineModules(import.meta.url, [
        {
          id: "server-extra",
          title: "Server extra",
          description: "Extends the HTTP module",
          supportedOn: [{ _tag: "kind", kind: "server" }],
          dependencies: [
            {
              _tag: "required-module",
              moduleId: "server-http",
              target: "self",
            },
          ],
          contributions: [],
        },
      ]);

      const { document, provenance } = yield* build(
        Catalog.include({ targets: [], modules: [group] }),
        { requires: ["official"], official },
      );

      assert.deepEqual(document.requires, ["official"]);
      assert.isEmpty(document.targets);
      assert.deepEqual(
        document.modules.map((m) => m.id),
        ["server-extra"],
      );
      assert.deepEqual(
        provenance.map((p) => p.subject),
        [{ _tag: "module", id: "server-extra" }],
      );
    }),
  );

  it.effect(
    "keeps exact imported target names and combines equivalent selectors",
    Effect.fnUntraced(function* () {
      const server = external("official").target("server");

      const { document } = yield* build(
        Catalog.module("plugin", {
          title: "Plugin",
          description: "Server plugin",
          on: [
            Server.named("api"),
            server.named("api"),
            server,
            server.named("billing"),
          ],
        }),
        { official },
      );

      assert.deepEqual(
        document.modules[0]?.supportedOn.map((rule) =>
          Predicate.isTagged(rule, "kind") ? rule.kind : rule.identity.toKey(),
        ),
        ["server/api", "server", "server/billing"],
      );
    }),
  );

  it.effect(
    "rejects an explicit Official reference even when a local target matches its kind",
    Effect.fnUntraced(function* () {
      const declarations = Effect.gen(function* () {
        yield* target("docs");
        yield* Catalog.module("plugin", {
          title: "Plugin",
          description: "Docs support",
          on: [external("official").target("docs")],
        });
      });

      const error = yield* Effect.flip(build(declarations, { official }));

      assert.include(error.message, "docs");
      assert.include(error.message.toLowerCase(), "official");
    }),
  );
  it.effect(
    "resolves an explicit module reference only in Official",
    Effect.fnUntraced(function* () {
      const Official = external("official");

      const entry = (id: string) =>
        build(
          Effect.gen(function* () {
            yield* Catalog.module("base", {
              title: "Base",
              description: "Local server base",
              on: ["server"],
            });
            yield* Catalog.module("plugin", {
              title: "Plugin",
              description: "Extends an Official server module",
              on: ["server"],
              dependencies: [Catalog.requiresModule(Official.module(id))],
            });
          }),
          { official },
        );

      const { document } = yield* entry("server-http");

      const dependency = document.modules.find(
        (module) => module.id === "plugin",
      )?.dependencies[0];

      assert.deepEqual(document.requires, ["official"]);
      assert.equal(
        dependency?._tag === "required-module" && String(dependency.moduleId),
        "server-http",
      );

      const error = yield* Effect.flip(entry("base"));
      assert.include(error.message, "base");
      assert.include(error.message.toLowerCase(), "official");
      assert.include(error.message, "plugin");
    }),
  );
  it.effect(
    "preserves the original failure of a linked Official loader",
    Effect.fnUntraced(function* () {
      const offline = { reason: "pinned catalog unavailable" };

      const error = yield* Effect.flip(
        build(Effect.void, {
          requires: ["official"],
          official: Effect.fail(offline),
        }),
      );

      assert.strictEqual(error, offline);
    }),
  );
});

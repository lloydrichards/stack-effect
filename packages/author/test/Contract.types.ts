import { expectTypeOf } from "@effect/vitest";
import {
  BuildRoot,
  buildEntry,
  type EntryDirectory,
  type CatalogBuildError,
  type BuildCatalogResult,
  type CatalogProgram,
} from "@stack-effect/author/Build";
import * as Define from "@stack-effect/author/Define";
import * as Template from "@stack-effect/author/Template";
import {
  Context,
  Effect,
  Layer,
  type FileSystem,
  type Path,
  pipe,
} from "effect";

class Generator extends Context.Service<Generator, { readonly text: string }>()(
  "catalog-contract/Generator",
) {}

// A type-only consumer. The project compiles this function without invoking it.
export const authorFeature = (ctx: Template.FileContext) => {
  const docs = Define.target({
    kind: "docs",
    title: "Docs",
    description: "Documentation",
  });

  const target = docs.named("manual");

  const app = Define.target({
    kind: "app",
    title: "App",
    description: "A client application",
  });

  const connect = Define.module("connect", {
    title: "Connect",
    description: "Add the client to the documentation index",
    on: [app],
    dependencies: [Define.requiresModule("index", { on: target })],
  });

  const clients = Define.requiresTarget(app.named(""), {
    role: "clients",
    fromModule: connect,
    cardinality: "many",
  });

  const edits = Define.forEach(clients, (client) => [
    Template.file(
      Template.targetPath(`${client.identifier.toString()}.md`),
      Generator.use((service) => Effect.succeed(service.text)),
    ),
  ]);

  const guarded = pipe(edits, Template.when(Template.User.runtime.is("bun")));

  const index = Define.module("index", {
    title: "Index",
    description: "Index",
    on: [target],
    dependencies: [clients],
    contributions: guarded,
  });

  const layer = Layer.effect(
    Generator,
    Effect.map(BuildRoot, (root) => ({ text: root })),
  );

  const feature = Effect.gen(function* () {
    yield* Define.target({
      kind: "workspace",
      title: "Workspace",
      description: "Project root",
    });
    yield* app;
    yield* docs;
    yield* connect;
    yield* index;
  });

  const entry = Define.define("acme", {}, feature);

  expectTypeOf(entry).toEqualTypeOf<CatalogProgram<never, Generator>>();
  const published = entry.pipe(Effect.provide(layer));
  expectTypeOf(published).toEqualTypeOf<CatalogProgram>();

  const rootLayer = BuildRoot.layer("..");
  expectTypeOf(rootLayer).toEqualTypeOf<
    Layer.Layer<BuildRoot, never, EntryDirectory | Path.Path>
  >();
  const rooted = published.pipe(Effect.provide(rootLayer));
  expectTypeOf(rooted).toEqualTypeOf<
    Effect.Effect<
      BuildCatalogResult,
      CatalogBuildError,
      EntryDirectory | FileSystem.FileSystem | Path.Path
    >
  >();
  expectTypeOf(buildEntry("./src/registry.ts")).toEqualTypeOf<
    Effect.Effect<
      BuildCatalogResult,
      CatalogBuildError,
      FileSystem.FileSystem | Path.Path
    >
  >();
  // The renderer still needs Generator after registration has finished.
  expectTypeOf(
    Define.define("acme", {}, feature.pipe(Effect.provide(layer))),
  ).toEqualTypeOf<CatalogProgram<never, Generator>>();
  // @ts-expect-error Root selection belongs to the entry's BuildRoot layer.
  void Define.define("acme", { root: ".." }, feature);

  const failed = Define.define(
    "acme",
    { official: Effect.fail("offline" as const) },
    Effect.fail("registration" as const),
  );

  expectTypeOf(failed).toEqualTypeOf<
    CatalogProgram<"offline" | "registration">
  >();
  expectTypeOf(ctx.config.byRuntime((r) => r)).toEqualTypeOf<
    Effect.Effect<Template.RuntimeFileBody>
  >();
  expectTypeOf(
    ctx.config.byRuntime(() => Effect.fail("missing" as const)),
  ).toEqualTypeOf<
    Effect.Effect<
      Template.RuntimeFileBody,
      Template.RuntimeVariantErrors<"missing">
    >
  >();
  // @ts-expect-error A many-target role only exposes packageName inside forEach.
  void clients.packageName;
  // @ts-expect-error A cross-target dependency requires an exact target.
  Define.requiresModule("other", { on: docs });
  void Define.module("unused", {
    title: "Unused",
    description: "Unused",
    // @ts-expect-error Every published module must have a target.
    on: [],
  });
  // @ts-expect-error A many-target dependency identifies the incoming module.
  Define.requiresTarget(target, { role: "clients", cardinality: "many" });
};

export const readRuntimeDuringPublication = function* () {
  // @ts-expect-error A publisher cannot yield the consumer's runtime.
  yield* Template.User.runtime;
};

import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { App, Workspace } from "./src/targets";

const Server = Catalog.target({
  kind: "server",
  title: "Server",
  description: "An API server",
});

const clients = Catalog.requiresTarget(App.named(""), {
  role: "clients",
  fromModule: "reader",
  cardinality: "many",
});

const Api = Catalog.module("server-api", {
  title: "API",
  description: "Serve the API",
  on: [Server],
  dependencies: [clients],
  contributions: Catalog.forEach(clients, (client) => [
    Catalog.file(
      Catalog.targetPath(`clients/${client.identifier.toString()}.txt`),
      client.packageName,
    ),
  ]),
});

const backend = Catalog.requiresModule(Api, {
  on: Server.named("api"),
  role: "backend",
});

const Reader = Catalog.module("reader", {
  title: "Reader",
  description: "Connect to the selected API server",
  on: [App],
  dependencies: [backend],
  contributions: [
    Catalog.packageJson(Catalog.targetPath("package.json")).dependency(
      backend.packageName,
      Catalog.workspaceDependency,
    ),
    Catalog.file(
      Catalog.targetPath("backend.txt"),
      Effect.succeed(`Connect to ${backend.packageName.toString()}.`),
    ),
  ],
});

export default Catalog.define(
  "my-catalog",
  {},
  Effect.gen(function* () {
    yield* Workspace;
    yield* App;
    yield* Server;
    yield* Api;
    yield* Reader;
  }),
).pipe(Effect.provide(Catalog.BuildRoot.layer(".")));

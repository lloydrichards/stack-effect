import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import {
  catalogSourcesFixture,
  parseRenderedCreateCommand,
  urls,
  withNodeServices,
} from "../fixtures/catalogSources";

const decodePlanOutput = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      outcomes: Schema.Array(Schema.Struct({ path: Schema.String })),
      createCommand: Schema.String,
    }),
  ),
);

const svc = { kind: "api", name: "svc" };
const backend = { kind: "server", name: "backend" };

describe("plan", () => {
  it.effect(
    "should plan the same files as create when stdin binds a dependency to a named server",
    () =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;
          const { stdout } = yield* run(
            ["plan", "-f", "raw", "--root", directory],
            {
              stdin: {
                selection: {
                  targets: [
                    { identity: svc, modules: [{ id: "api-web" }] },
                    { identity: backend, modules: [{ id: "server-provider" }] },
                  ],
                  bindings: [
                    {
                      owner: svc,
                      moduleId: "api-web",
                      role: "server",
                      target: backend,
                    },
                  ],
                },
                config: {
                  name: "bound",
                  runtime: { _tag: "bun" },
                  catalogs: [{ name: "providers", url: urls.providers }],
                },
              },
            },
          );
          const { outcomes, createCommand } = yield* decodePlanOutput(
            stdout.join("\n"),
          );
          const planned = outcomes.map((outcome) => outcome.path);
          assert.include(createCommand, "--bind-target");

          const other = path.join(directory, "created");
          yield* fs.makeDirectory(other);
          yield* run([
            ...parseRenderedCreateCommand(createCommand),
            "--yes",
            "--root",
            other,
          ]);
          const created = yield* fs.readDirectory(path.join(other, "bound"), {
            recursive: true,
          });
          assert.includeMembers(created, planned);
        }),
      ),
    60_000,
  );
});

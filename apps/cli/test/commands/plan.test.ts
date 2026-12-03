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
const workspace = { kind: "workspace", name: "" };
const backend = { kind: "server", name: "backend" };
const provider = { identity: backend, modules: [{ id: "server-provider" }] };

const cases = [
  {
    name: "a named target",
    owner: svc,
    moduleId: "api-web",
    targets: [
      { identity: workspace, modules: [] },
      { identity: svc, modules: [{ id: "api-web" }] },
      provider,
    ],
  },
  {
    name: "an unnamed workspace",
    owner: workspace,
    moduleId: "server-preset",
    targets: [{ identity: workspace, modules: [{ id: "server-preset" }] }],
  },
];

describe("plan", () => {
  it.effect.each(cases)(
    "should plan the files create writes when stdin binds $name to a named server",
    ({ owner, moduleId, targets }) =>
      withNodeServices(
        Effect.gen(function* () {
          const { run, directory, fs, path } = yield* catalogSourcesFixture;

          const { stdout } = yield* run(
            ["plan", "-f", "raw", "--root", directory],
            {
              stdin: {
                selection: {
                  targets,
                  bindings: [
                    { owner, moduleId, role: "server", target: backend },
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

          assert.include(createCommand, "--bind-target");

          const other = path.join(directory, "created");
          yield* fs.makeDirectory(other);
          yield* run([
            ...parseRenderedCreateCommand(createCommand),
            "--yes",
            "--root",
            other,
          ]);
          const project = path.join(other, "bound");
          const entries = yield* fs.readDirectory(project, { recursive: true });

          const files = yield* Effect.filter(entries, (entry) =>
            Effect.map(
              fs.stat(path.join(project, entry)),
              (info) => info.type === "File",
            ),
          );

          // create also writes the config, which Plan leaves to the caller.
          assert.sameMembers(
            files.filter((file) => file !== "stack.effect.json"),
            outcomes.map((outcome) => outcome.path),
          );
        }),
      ),
    60_000,
  );
});

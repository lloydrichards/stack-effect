import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  catalogSourcesFixture,
  withNodeServices,
} from "../fixtures/catalogSources";

const message =
  "Project name must be '.' or a single safe directory name, such as 'my-app'";

describe("project name argument", () => {
  for (const command of ["init", "create"]) {
    for (const name of ["a/b", "../x", "node_modules", "C:foo"]) {
      it.effect(`${command} rejects ${name} before planning`, () =>
        withNodeServices(
          Effect.gen(function* () {
            const cli = yield* catalogSourcesFixture;
            const { stderr } = yield* cli.runFailing([
              command,
              name,
              "--yes",
              "--no-git",
              "--root",
              cli.directory,
            ]);

            assert.include(stderr.join("\n"), message);
            assert.deepStrictEqual(
              yield* cli.fs.readDirectory(cli.directory),
              [],
            );
          }),
        ),
      );
    }
  }
});

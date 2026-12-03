import { ProjectName } from "@repo/domain/StackConfig";
import { Effect, Option, Path, Schema } from "effect";

export const resolveNameAndRoot = Effect.fn("resolveNameAndRoot")(function* (
  nameInput: string,
  rootFlag: Option.Option<string>,
) {
  const path = yield* Path.Path;
  const base = Option.getOrElse(rootFlag, () => process.cwd());

  if (nameInput === ".") {
    const resolved = path.resolve(base);
    const projectName = path.basename(resolved);

    if (!Schema.is(ProjectName)(projectName)) {
      return yield* Effect.fail(
        `The folder name '${projectName}' is not a valid project name. Rename the folder to set up in place, or pass a name to create a subdirectory.`,
      );
    }

    return { projectName, repositoryRoot: resolved };
  }

  return {
    projectName: nameInput,
    repositoryRoot: path.resolve(base, nameInput),
  };
});

import { NodeRuntime } from "@effect/platform-node";
import { Console, Data, Effect, FileSystem, Layer, Path, Schema } from "effect";
import pkg from "../package.json";
import { stackEffectCommand } from "../src/command";
import {
  collectCliReference,
  validateCliReference,
} from "../src/docs/CliReference";
import { renderCliReferencePages } from "../src/docs/CliReferenceMarkdown";
import { StackEffectLayer } from "../src/runtime";
import { RecipeExampleLayer, recipeExamples } from "./recipe-examples";

class CliReferenceValidationError extends Data.TaggedError(
  "CliReferenceValidationError",
)<{
  readonly errors: ReadonlyArray<string>;
}> {
  override get message(): string {
    return `Invalid CLI documentation:\n${this.errors.join("\n")}`;
  }
}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manifest = yield* collectCliReference(stackEffectCommand, pkg.version);
  const validationErrors = validateCliReference(manifest);

  const outputDirectory = path.resolve(
    import.meta.dir,
    "../../docs/app/content/reference/cli",
  );

  if (validationErrors.length > 0) {
    return yield* new CliReferenceValidationError({
      errors: validationErrors,
    });
  }

  yield* fs.makeDirectory(outputDirectory, { recursive: true });

  const examples = yield* recipeExamples.pipe(
    Effect.flatMap(
      Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: 2 })),
    ),
  );

  const writeIfChanged = Effect.fnUntraced(function* (
    file: string,
    content: string,
  ) {
    const outputPath = path.join(outputDirectory, file);
    const exists = yield* fs.exists(outputPath);
    const current = exists ? yield* fs.readFileString(outputPath) : undefined;

    if (current === content) return false;

    yield* fs.writeFileString(outputPath, content);

    return true;
  });

  yield* writeIfChanged("examples.json", examples + "\n");

  const pages = renderCliReferencePages(manifest);
  const expectedFiles = new Set(pages.map((page) => `${page.slug}.mdx`));

  const updatedPages = yield* Effect.forEach(pages, (page) =>
    writeIfChanged(`${page.slug}.mdx`, page.content),
  );

  const existingFiles = yield* fs.readDirectory(outputDirectory);

  const staleFiles = existingFiles.filter(
    (file) => file.endsWith(".mdx") && !expectedFiles.has(file),
  );

  yield* Effect.forEach(
    staleFiles,
    (file) => fs.remove(path.join(outputDirectory, file)),
    { discard: true },
  );
  const updatedCount = updatedPages.filter(Boolean).length;
  yield* Console.log(
    `Generated ${pages.length} CLI reference pages (${updatedCount} updated, ${staleFiles.length} removed) in ${path.relative(process.cwd(), outputDirectory)}`,
  );
});

NodeRuntime.runMain(
  program.pipe(
    Effect.provide(
      RecipeExampleLayer.pipe(Layer.provideMerge(StackEffectLayer)),
    ),
  ),
);

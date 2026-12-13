import {
  Config,
  ConfigProvider,
  Effect,
  FileSystem,
  type Layer,
  Option,
  Path,
} from "effect";
import type { PlatformError } from "effect/PlatformError";

// Internal helper: the deployed module must retain a stack.effect.json ancestor.
export const resolveRuntimeAsset = (
  moduleUrl: URL,
  relativeAssetPath: string,
): Effect.Effect<
  string,
  Config.ConfigError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const modulePath = yield* path.fromFileUrl(moduleUrl);

    const findRoot = Effect.fnUntraced(function* (
      directory: string,
    ): Effect.fn.Return<string, ConfigProvider.SourceError | PlatformError> {
      const marker = path.join(directory, "stack.effect.json");

      if (yield* fs.exists(marker)) {
        const info = yield* fs.stat(marker);

        if (info.type !== "File") {
          return yield* new ConfigProvider.SourceError({
            message: `Project marker is not a file: ${marker}`,
          });
        }

        return directory;
      }

      const parent = path.dirname(directory);

      if (parent === directory) {
        return yield* new ConfigProvider.SourceError({
          message: "No ancestor stack.effect.json file was found.",
        });
      }

      return yield* findRoot(parent);
    });

    const root = yield* findRoot(path.dirname(modulePath));

    return path.join(root, relativeAssetPath);
  }).pipe(
    Effect.mapError(
      (cause) =>
        new Config.ConfigError(
          new ConfigProvider.SourceError({
            message:
              "Cannot resolve a default runtime asset. Keep a stack.effect.json file above the deployed module, or set DATABASE_FILE / MIGRATIONS_DIRECTORY to absolute paths explicitly.",
            cause,
          }),
        ),
    ),
  );

const provideConfigPlatform = <A>(
  resolve: Effect.Effect<A, Config.ConfigError, FileSystem.FileSystem | Path.Path>,
  platform: Layer.Layer<FileSystem.FileSystem | Path.Path>,
): Effect.Effect<A, Config.ConfigError> =>
  resolve.pipe(
    // {{stack:#if effectOxlint}}oxlint-disable-next-line effecttsgo/strict-effect-provide -- {{stack:/if}}Config.mapEffect cannot carry FileSystem or Path requirements. The exported Config values resolve paths with the selected platform before returning plain settings.
    Effect.provide(platform),
  );

export const makeDatabaseConfig = (
  moduleUrl: URL,
  targetPath: string,
  platform: Layer.Layer<FileSystem.FileSystem | Path.Path>,
): Config.Config<{ filename: string }> => {
  const defaultFile =
    targetPath === "packages/db"
      ? "data/app.sqlite"
      : `data/${targetPath}/app.sqlite`;

  return Config.all({
    filename: Config.String("DATABASE_FILE").pipe(
      Config.option,
      Config.mapEffect((filename) =>
        Option.match(filename, {
          onSome: (filename) => Effect.succeed(filename),
          onNone: () => provideConfigPlatform(resolveRuntimeAsset(moduleUrl, defaultFile), platform),
        }),
      ),
    ),
  });
};

// Explicit migration directories must be absolute; defaults use the project marker.
export const MigrationsDirectorySetting = Config.String("MIGRATIONS_DIRECTORY").pipe(Config.option);

export const resolveMigrationsDirectory = (
  moduleUrl: URL,
  relativeMigrationPath: string,
  directory: Option.Option<string>,
): Effect.Effect<string, Config.ConfigError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    return yield* Option.match(directory, {
      onNone: () => resolveRuntimeAsset(moduleUrl, relativeMigrationPath),
      onSome: (directory) =>
        path.isAbsolute(directory)
          ? Effect.succeed(directory)
          : Effect.fail(
              new Config.ConfigError(
                new ConfigProvider.SourceError({
                  message:
                    "MIGRATIONS_DIRECTORY must be an absolute path. Set an absolute path to runtime-loadable migration assets, or omit it to use the project marker default.",
                }),
              ),
            ),
    });
  });

export const makeMigrationsDirectoryConfig = (
  moduleUrl: URL,
  relativeMigrationPath: string,
  platform: Layer.Layer<FileSystem.FileSystem | Path.Path>,
): Config.Config<string> =>
  MigrationsDirectorySetting.pipe(
    Config.mapEffect((directory) =>
      provideConfigPlatform(resolveMigrationsDirectory(moduleUrl, relativeMigrationPath, directory), platform),
    ),
  );

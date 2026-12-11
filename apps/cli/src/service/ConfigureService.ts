import { StackConfig } from "@repo/domain/StackConfig";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Predicate,
  Schema,
  SchemaIssue,
} from "effect";

export { StackConfig };

export const CONFIG_FILENAME = "stack.effect.json";

class MissingConfigError extends Schema.TaggedError<
  MissingConfigError,
  { readonly brand: unique symbol }
>()("MissingConfigError", { path: Schema.String }) {
  override get message(): string {
    return `No ${CONFIG_FILENAME} found at ${this.path}. Run 'stack-effect init' first.`;
  }
}

class MalformedConfigError extends Schema.TaggedError<
  MalformedConfigError,
  { readonly brand: unique symbol }
>()("MalformedConfigError", { path: Schema.String, field: Schema.String }) {
  override get message(): string {
    return `Invalid ${CONFIG_FILENAME} at ${this.path}${this.field ? ` (field ${this.field})` : ""}`;
  }
}

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();

class ConfigFileError extends Schema.TaggedError<
  ConfigFileError,
  { readonly brand: unique symbol }
>()("ConfigFileError", { path: Schema.String, cause: Schema.Defect() }) {
  override get message(): string {
    return `Could not read ${CONFIG_FILENAME} at ${this.path}`;
  }
}

export class ConfigureService extends Context.Service<ConfigureService>()(
  "ConfigureService",
  {
    make: Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const configPath = (repositoryRoot: string) =>
        `${repositoryRoot}/${CONFIG_FILENAME}`;

      const readConfigDocument = (repositoryRoot: string) =>
        Effect.gen(function* () {
          const location = configPath(repositoryRoot);

          const raw = yield* fs
            .readFile(location)
            .pipe(
              Effect.mapError((error) =>
                Predicate.isTagged(error.reason, "NotFound")
                  ? new MissingConfigError({ path: location })
                  : new ConfigFileError({ path: location, cause: error }),
              ),
            );

          const contents = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
            raw,
          );

          const config = yield* Schema.decodeEffect(
            Schema.fromJsonString(StackConfig),
          )(contents.replace(/^\uFEFF/u, "")).pipe(
            Effect.mapError((error) => {
              const field = formatIssues(error.issue)
                .issues[0]?.path?.map((part) =>
                  String(Predicate.isObject(part) ? part.key : part),
                )
                .join(".");

              return new MalformedConfigError({
                path: location,
                field: field ?? "",
              });
            }),
          );

          return { config, contents };
        });

      const readConfig = (root: string) =>
        readConfigDocument(root).pipe(Effect.map(({ config }) => config));

      const writeConfig = (repositoryRoot: string, config: StackConfig) =>
        Effect.gen(function* () {
          const json = yield* Schema.encodeEffect(
            Schema.fromJsonString(StackConfig, { space: 2 }),
          )(config);

          yield* fs.makeDirectory(repositoryRoot, { recursive: true });
          yield* fs.writeFileString(configPath(repositoryRoot), `${json}\n`);
        });

      return {
        configPath,
        readConfig,
        readConfigDocument,
        writeConfig,
      } as const;
    }),
  },
) {
  static layer = Layer.effect(ConfigureService, ConfigureService.make);
}

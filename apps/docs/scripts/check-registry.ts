import { OFFICIAL_CATALOG_CAPABILITY_QUERY } from "@repo/domain/Catalog";
import {
  Config,
  Console,
  Data,
  Effect,
  Exit,
  Option,
  Redacted,
  Schema,
} from "effect";
import { FetchHttpClient } from "effect/http";
import {
  AUTHOR_CATALOG_ASSET_PATH,
  CATALOG_ASSET_PATH,
  CONFIG_SCHEMA_ASSET_PATH,
  LABS_CATALOG_ASSET_PATH,
} from "./catalog-registry-assets";
import { checkRegistry } from "./registry-checks";

// Checks a deployed docs origin, for example after a production deploy:
// bun run --cwd apps/docs check:registry https://stack-effect.lloydrichards.dev

class RegistryCheckFailed extends Data.TaggedError("RegistryCheckFailed")<{
  readonly message: string;
}> {}

const [base = ""] = process.argv.slice(2);

const program = Effect.gen(function* () {
  if (!URL.canParse(base))
    return yield* new RegistryCheckFailed({
      message:
        "Usage: check:registry <origin>, for example https://stack-effect.lloydrichards.dev",
    });

  const bypass = yield* Config.option(
    Config.schema(
      Schema.Redacted(Schema.String),
      "VERCEL_AUTOMATION_BYPASS_SECRET",
    ),
  );

  const origin = new URL(base);

  const results = yield* checkRegistry(origin, [
    CATALOG_ASSET_PATH,
    `${CATALOG_ASSET_PATH}?${OFFICIAL_CATALOG_CAPABILITY_QUERY}`,
    AUTHOR_CATALOG_ASSET_PATH,
    LABS_CATALOG_ASSET_PATH,
    CONFIG_SCHEMA_ASSET_PATH,
  ]).pipe(
    Effect.provideService(
      FetchHttpClient.RequestInit,
      Option.isSome(bypass)
        ? {
            redirect: "manual",
            headers: {
              "x-vercel-protection-bypass": Redacted.value(bypass.value),
            },
          }
        : { redirect: "manual" },
    ),
  );

  yield* Effect.forEach(results, (check) =>
    Console.log(
      `${check.ok ? "PASS" : "FAIL"}  ${check.path}  ${check.check}  (${check.detail})`,
    ),
  );
  const failed = results.filter((check) => !check.ok).length;

  if (failed > 0)
    return yield* new RegistryCheckFailed({
      message: `${failed} of ${results.length} registry checks failed for ${base}`,
    });
  yield* Console.log(
    `All ${results.length} registry checks passed for ${base}`,
  );
});

const exit = await Effect.runPromiseExit(
  program.pipe(
    Effect.tapError((error) => Console.error(error.message)),
    Effect.provide(FetchHttpClient.layer),
  ),
);

if (Exit.isFailure(exit)) process.exitCode = 1;

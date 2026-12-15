import { Console, Effect } from "effect";
import { build, reportError, runMain, Services } from "./platform.ts";

// Runs every build check without writing output. Each issue names the
// definition source and template file that caused it.
const main = build.pipe(
  Effect.flatMap(({ document }) =>
    Console.log(
      `Catalog ${document.catalogId} is valid: ${document.targets.length} targets, ${document.modules.length} modules`,
    ),
  ),
);

runMain(main.pipe(Effect.tapError(reportError), Effect.provide(Services)), {
  disableErrorReporting: true,
});

// @effect-diagnostics nodeBuiltinImport:off
import { fileURLToPath } from "node:url";
import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

export const root = fileURLToPath(new URL("../", import.meta.url));

export const target = (kind: string) =>
  Catalog.target({ kind, title: kind, description: kind });

export const build = <A, E, R, OE = never, OR = never>(
  declarations: Effect.Effect<A, E, R>,
  options: Catalog.BuildOptions<OE, OR> = {},
) =>
  Catalog.define("acme", options, declarations).pipe(
    Effect.provideService(Catalog.BuildRoot, root),
  );

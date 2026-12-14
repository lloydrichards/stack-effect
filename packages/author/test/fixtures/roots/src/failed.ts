import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";

export const failure = { message: "registration refused" } as const;

export default Catalog.define("failed", {}, Effect.fail(failure)).pipe(
  Effect.provide(Catalog.BuildRoot.layer(".")),
);

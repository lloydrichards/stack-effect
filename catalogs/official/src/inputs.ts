import type { ContributionInput, ModuleInput } from "@stack-effect/author";
import { Data } from "effect";

// These are author inputs. Paths can still contain template references.
export const contribution = Data.taggedEnum<ContributionInput>();

export const dependency =
  Data.taggedEnum<ModuleInput["dependencies"][number]>();

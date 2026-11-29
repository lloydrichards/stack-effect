import { Schema } from "effect";
import { DependencyRole, ModuleId, TargetIdentity } from "./Catalog";

/** Explicitly chooses the target for one role on an attached module. */
export const DependencyBinding = Schema.Struct({
  owner: TargetIdentity,
  moduleId: ModuleId,
  role: DependencyRole,
  target: TargetIdentity,
});

export type DependencyBinding = typeof DependencyBinding.Type;

/** Finds the selected identity for a role, preserving its requested name. */
export const dependencyBindingFor = (
  bindings: ReadonlyArray<DependencyBinding>,
  requester: {
    owner: TargetIdentity;
    moduleId: ModuleId;
    role: string | undefined;
  },
  fallback: TargetIdentity,
): DependencyBinding | undefined =>
  bindings.find(
    (binding) =>
      binding.role === requester.role &&
      binding.moduleId === requester.moduleId &&
      binding.owner.toKey() === requester.owner.toKey() &&
      binding.target.kind === fallback.kind,
  );

/**
 * Captures the user's explicit intent: which targets to scaffold and which
 * modules to attach to each target.
 *
 * A Selection is the entry point of the scaffold pipeline. It contains no
 * dependency resolution — that is the responsibility of the Blueprint stage.
 *
 * @category Selection
 * @since 1.0.0
 */
export const Selection = Schema.Struct({
  bindings: Schema.optionalKey(Schema.Array(DependencyBinding)),
  targets: Schema.Array(
    Schema.Struct({
      identity: TargetIdentity,
      modules: Schema.Array(
        Schema.Struct({
          id: ModuleId,
        }),
      ),
    }),
  ),
});

export type Selection = typeof Selection.Type;

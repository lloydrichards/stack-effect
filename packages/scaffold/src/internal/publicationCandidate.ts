import {
  type PackageOwner,
  type PlanBaseline,
  RepositoryPath,
} from "@repo/domain/Plan";
import type { CheckoutIdentity } from "../Plan";
import type { WriteRequest } from "./atomicWriter";

/** @internal */
export const manifestPathOf = (owner: PackageOwner) =>
  RepositoryPath.make(`${owner.path}/package.json`);

/** @internal */
export type WriteBatch = {
  readonly baseline: PlanBaseline;
  readonly writes: ReadonlyArray<WriteRequest>;
  readonly skipped: ReadonlyArray<RepositoryPath>;
  readonly owners: ReadonlyArray<PackageOwner>;
};

/** @internal */
export const orderWrites = (
  writes: ReadonlyArray<WriteRequest>,
  owners: ReadonlyArray<PackageOwner>,
) => {
  const manifests = new Set(owners.map(manifestPathOf));

  // Publish package boundaries before files inside them.
  return [
    ...writes.filter(({ path }) => manifests.has(path)),
    ...writes.filter(({ path }) => !manifests.has(path)),
  ];
};

/**
 * An invocation-local set of prepared write inputs and checkout guards.
 *
 * @internal
 */
export class PublicationCandidate {
  readonly #publication: {
    readonly batch: WriteBatch;
    readonly identity: CheckoutIdentity;
  };

  constructor(batch: WriteBatch, identity: CheckoutIdentity) {
    this.#publication = { batch, identity };
    // Keep the internal constructor and reader out of the public token.
    Object.setPrototypeOf(this, null);
  }

  static read(candidate: PublicationCandidate) {
    return #publication in candidate ? candidate.#publication : undefined;
  }
}

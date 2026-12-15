import * as Catalog from "@stack-effect/author";

const pkg = Catalog.packageJson();

/** Expose a top-level TypeScript source file under its own package subpath. */
export const exportSource = (name: string) =>
  pkg.export(`./${name}`, `./src/${name}.ts`);

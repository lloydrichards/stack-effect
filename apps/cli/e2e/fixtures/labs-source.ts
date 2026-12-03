export const labsFixtureUrl =
  "https://fixture.example.test/registry/v1/labs.json";

export const labsCatalogArgs = [
  "--catalog",
  "official",
  "--catalog",
  `labs=${labsFixtureUrl}`,
  // Install, lint, and format need consent once a custom catalog is loaded.
  "--trust",
] as const;

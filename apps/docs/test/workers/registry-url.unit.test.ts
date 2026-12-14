import { assert, test } from "@effect/vitest";
import { registryUrl } from "../../app/workers/recipe-builder/registry-url";

test.each([
  [
    "/",
    "https://docs.example.test/registry/v1/catalog.json?capability=create-only",
  ],
  [
    "/stack-effect",
    "https://docs.example.test/stack-effect/registry/v1/catalog.json?capability=create-only",
  ],
  [
    "/stack-effect/",
    "https://docs.example.test/stack-effect/registry/v1/catalog.json?capability=create-only",
  ],
])(
  "should resolve the catalog under the app origin when the base path is %s",
  (basePath, expected) => {
    assert.strictEqual(
      registryUrl("https://docs.example.test", basePath),
      expected,
    );
  },
);

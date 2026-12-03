import { assert, describe, it } from "@effect/vitest";
import {
  ModuleId,
  TargetKind,
  CustomCatalogSource,
} from "@repo/domain/Catalog";
import { Option, Schema } from "effect";
import {
  initialRecipeBuilderValues,
  RecipeBuilderFormValues,
  resolvedOwnerKey,
  toRecipePreviewInput,
} from "../../../app/components/recipe-builder/form";
import { fullStackRecipeFixture } from "./recipe-fixtures";

const decodeForm = Schema.decodeUnknownOption(RecipeBuilderFormValues);

describe("recipe builder form", () => {
  it("uses the canonical identity for a catalog default with spaces", () => {
    assert.strictEqual(
      resolvedOwnerKey({ kind: "server", name: "" }, "Main API"),
      resolvedOwnerKey({ kind: "server", name: "main-api" }, "Main API"),
    );
  });

  it.each(["Invalid Name", "sdk//web", "../web", "sdk/con"])(
    "should reject %s when it is outside the safe canonical path format",
    (name) => {
      const result = decodeForm({
        ...initialRecipeBuilderValues,
        targets: [
          {
            id: "client-1",
            kind: "client-react",
            name,
            modules: [],
          },
        ],
      });

      assert.strictEqual(Option.isNone(result), true);
    },
  );

  it.each([
    { name: "my-app", valid: true },
    { name: ".", valid: false },
    { name: "acme/app", valid: false },
    { name: "node_modules", valid: false },
  ])(
    "should accept only a project name the CLI can create: $name",
    ({ name, valid }) => {
      const result = decodeForm({
        ...initialRecipeBuilderValues,
        config: { ...initialRecipeBuilderValues.config, name },
      });

      assert.strictEqual(Option.isSome(result), valid);
    },
  );

  it("should reject target identities when their kind and name are duplicated", () => {
    const target = {
      id: "client-1",
      kind: "client-react",
      name: "web",
      modules: [],
    };

    const result = decodeForm({
      ...initialRecipeBuilderValues,
      targets: [target, { ...target, id: "client-2" }],
    });

    assert.strictEqual(Option.isNone(result), true);
  });
});

describe("recipe preview input", () => {
  it("should represent None tooling choices as absent configuration instead of empty module IDs", () => {
    const input = toRecipePreviewInput({
      ...initialRecipeBuilderValues,
      config: {
        ...initialRecipeBuilderValues.config,
        monorepo: "",
        lint: "",
        format: "",
        test: "",
      },
    });

    assert.isUndefined(input.config.monorepo);
    assert.isUndefined(input.config.lint);
    assert.isUndefined(input.config.format);
    assert.isUndefined(input.config.test);
  });

  const ext = Schema.decodeSync(CustomCatalogSource)({
    name: "ext",
    url: "https://ext.example.test/v1.json",
  });

  it("should keep official tool, database, and Git choices when the official catalog is selected", () => {
    const input = toRecipePreviewInput({
      ...fullStackRecipeFixture,
      config: {
        ...fullStackRecipeFixture.config,
        catalogs: [{ name: "official" }, ext],
      },
      targets: [
        ...fullStackRecipeFixture.targets,
        {
          id: "db",
          kind: "package-db",
          name: "db",
          modules: ["package-db-sqlite"],
        },
      ],
      gitEnabled: true,
    });

    const targets = input.recipe.targets.map(({ target }) => target.kind);
    const modules = input.recipe.targets.flatMap(({ modules }) => modules);

    assert.strictEqual(input.config.lint, fullStackRecipeFixture.config.lint);
    assert.include(targets, TargetKind.make("workspace"));
    assert.include(targets, TargetKind.make("package-db"));
    assert.include(modules, ModuleId.make("workspace-devenv-git"));
  });

  it("preserves explicitly named tools and modules in a custom-only recipe", () => {
    const input = toRecipePreviewInput({
      ...fullStackRecipeFixture,
      config: { ...fullStackRecipeFixture.config, catalogs: [ext] },
      targets: [
        ...fullStackRecipeFixture.targets,
        {
          id: "db",
          kind: "package-db",
          name: "db",
          modules: ["package-db-sqlite"],
        },
      ],
      gitEnabled: true,
      developerExperienceModules: ["workspace-devenv-husky"],
    });

    const modules = input.recipe.targets.flatMap(({ modules }) => modules);

    assert.strictEqual(input.config.monorepo, "turbo");
    assert.strictEqual(input.config.lint, "biome");
    assert.strictEqual(input.config.format, "biome");
    assert.notInclude(modules, ModuleId.make("workspace-devenv-git"));
    assert.include(modules, ModuleId.make("workspace-devenv-husky"));
    assert.include(modules, ModuleId.make("package-db-sqlite"));
  });
});

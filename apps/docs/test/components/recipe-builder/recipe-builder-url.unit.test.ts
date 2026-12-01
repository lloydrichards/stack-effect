import { assert, describe, expect, it } from "@effect/vitest";
import { CustomCatalogSource } from "@repo/domain/Catalog";
import { RecipeTargetString } from "@repo/domain/Recipe";
import { Schema } from "effect";
import {
  decodeRecipeBuilderUrl,
  encodeRecipeBuilderUrl,
} from "../../../app/components/recipe-builder/recipe-builder-url";
import { toggleTargetModule } from "../../../app/components/recipe-builder/target-selector/state";
import { CatalogModule } from "../../../app/workers/recipe-builder/domain";
import {
  clientModuleFixture,
  clientTargetFixture,
  recipeCatalogFixture,
  fullStackRecipeFixture,
} from "./recipe-fixtures";

describe("recipe builder URL", () => {
  it("keeps different app kinds whose old folder keys were the same", () => {
    const params = new URLSearchParams();
    params.append("name", "same-key");
    params.append("target", "server-mcp/sdk/foo:mcp-tools");
    params.append("target", "server/sdk/mcp-foo:server-http-api");

    const decoded = decodeRecipeBuilderUrl(params);

    assert.isUndefined(decoded.issue);
    expect(
      encodeRecipeBuilderUrl(decoded.initialValues).getAll("target"),
    ).toEqual(params.getAll("target").sort());
  });

  it("migrates an old preset override into a portable binding", () => {
    const params = new URLSearchParams([
      ["name", "my-app"],
      ["target", "workspace/my-app:workspace-alchemy-cafe"],
      ["target", "cloudflare-worker/services/api:cafe-app-binding"],
      ["cafe-target", "cloudflare-worker/services/api"],
    ]);
    const decoded = decodeRecipeBuilderUrl(params);

    assert.isUndefined(decoded.issue);
    assert.deepEqual(decoded.initialValues.targets, []);
    const encoded = encodeRecipeBuilderUrl(decoded.initialValues);
    assert.isFalse(encoded.has("cafe-target"));
    assert.deepEqual(JSON.parse(encoded.get("bind-target") ?? "null"), {
      owner: { kind: "workspace", name: "" },
      moduleId: "workspace-alchemy-cafe",
      role: "api",
      target: { kind: "cloudflare-worker", name: "services/api" },
    });
    assert.deepEqual(
      decodeRecipeBuilderUrl(encoded).initialValues,
      decoded.initialValues,
    );
  });

  it("restores which target and module brought in a dependency", () => {
    const encoded = encodeRecipeBuilderUrl(fullStackRecipeFixture);
    const decoded = decodeRecipeBuilderUrl(encoded);

    assert.isUndefined(decoded.issue);
    // toEqual ignores the decoded `catalogs: undefined` key; assert.deepStrictEqual does not.
    expect(decoded.initialValues.config).toEqual(fullStackRecipeFixture.config);
    assert.strictEqual(
      decoded.initialValues.gitEnabled,
      fullStackRecipeFixture.gitEnabled,
    );
    assert.strictEqual(
      encodeRecipeBuilderUrl(decoded.initialValues).toString(),
      encoded.toString(),
    );
    const client = decoded.initialValues.targets.find(
      (target) => target.kind === "client-react",
    );
    expect(
      decoded.initialValues.targets.find((target) => target.kind === "server"),
    ).toMatchObject({
      addedByDependency: true,
      requirements: [
        {
          sourceTargetId: client?.id,
          sourceModuleId: "client-react-http-api",
          moduleId: "server-http-api",
          addedModule: true,
        },
      ],
    });
    assert.deepStrictEqual(decoded.initialValues.supportSelections, []);
  });

  it.each([false, true])(
    "restores same-target implications and removes only automatically added modules (already selected: %s)",
    (alreadySelected) => {
      const implied = "client-react-http-api-todos";
      const source = Schema.decodeUnknownSync(CatalogModule)({
        ...clientModuleFixture,
        implies: [{ targetKind: clientTargetFixture.kind, moduleId: implied }],
      });
      const target = {
        ...clientTargetFixture,
        modules: [
          ...clientTargetFixture.modules,
          ...(alreadySelected ? [implied] : []),
        ],
      };
      const toggle = (current: typeof clientTargetFixture) =>
        toggleTargetModule(
          [current],
          current,
          source,
          [source],
          recipeCatalogFixture,
          () => 1,
        );
      const encoded = encodeRecipeBuilderUrl({
        ...fullStackRecipeFixture,
        targets: toggle(target),
      });
      const decoded = decodeRecipeBuilderUrl(encoded);
      assert.isUndefined(decoded.issue);
      const [restored] = decoded.initialValues.targets;
      assert.isDefined(restored);
      assert.deepStrictEqual(restored.requirements, [
        {
          sourceTargetId: restored.id,
          sourceModuleId: source.id,
          moduleId: implied,
          addedModule: !alreadySelected,
        },
      ]);
      expect(toggle(restored)).toMatchObject([
        { modules: target.modules, requirements: [] },
      ]);
    },
  );

  it("round trips Deno with its own package manager", () => {
    const values = {
      ...fullStackRecipeFixture,
      config: {
        ...fullStackRecipeFixture.config,
        runtime: { _tag: "deno" as const },
        monorepo: undefined,
        lint: undefined,
        format: undefined,
      },
    };
    const encoded = encodeRecipeBuilderUrl(values);
    const decoded = decodeRecipeBuilderUrl(encoded);

    assert.strictEqual(encoded.get("runtime"), "deno");
    assert.strictEqual(encoded.get("package-manager"), "deno");
    assert.isUndefined(decoded.issue);
    assert.deepStrictEqual(decoded.initialValues.config.runtime, {
      _tag: "deno",
    });
    assert.strictEqual(decoded.initialValues.config.typescript, "6");
    assert.isUndefined(decoded.initialValues.config.monorepo);
    assert.isUndefined(decoded.initialValues.config.lint);
    assert.isUndefined(decoded.initialValues.config.format);
  });

  it("keeps explicit Deno tooling choices in a share URL", () => {
    const values = {
      ...fullStackRecipeFixture,
      config: {
        ...fullStackRecipeFixture.config,
        runtime: { _tag: "deno" as const },
        typescript: "7" as const,
        monorepo: "vite-plus" as const,
        lint: "oxlint" as const,
        format: "oxfmt" as const,
      },
    };
    const encoded = encodeRecipeBuilderUrl(values);
    const decoded = decodeRecipeBuilderUrl(encoded);

    assert.strictEqual(encoded.get("typescript"), "7");
    assert.strictEqual(encoded.get("monorepo"), "vite-plus");
    assert.strictEqual(encoded.get("lint"), "oxlint");
    assert.strictEqual(encoded.get("format"), "oxfmt");
    assert.isUndefined(decoded.issue);
    assert.strictEqual(decoded.initialValues.config.typescript, "7");
    assert.strictEqual(decoded.initialValues.config.monorepo, "vite-plus");
    assert.strictEqual(decoded.initialValues.config.lint, "oxlint");
    assert.strictEqual(decoded.initialValues.config.format, "oxfmt");
  });

  it("infers Deno from a shared URL with only its package manager", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams("package-manager=deno"),
    );

    assert.isUndefined(decoded.issue);
    assert.deepStrictEqual(decoded.initialValues.config.runtime, {
      _tag: "deno",
    });
  });

  it("restores explicit Deno tooling choices", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams(
        "runtime=deno&package-manager=deno&typescript=7&monorepo=vite-plus&lint=oxlint&format=oxfmt",
      ),
    );

    assert.isUndefined(decoded.issue);
    assert.containSubset(decoded.initialValues.config, {
      runtime: { _tag: "deno" },
      typescript: "7",
      monorepo: "vite-plus",
      lint: "oxlint",
      format: "oxfmt",
    });
  });

  it("rejects malformed, unknown, and conflicting shared links without a partial restore", () => {
    [
      "?target=server/api:",
      "?runtime=bun&package-manager=pnpm",
      "?runtime=deno&package-manager=npm",
      "?runtime=node&package-manager=deno",
      "?runtime=node&runtime=bun&package-manager=pnpm",
      "?target=server/api:server-http-api,server-http-api",
      "?name=demo&utm_source=newsletter",
      "?name=--trust",
      "?name=shared-recipe&target=workspace/shared-recipe:workspace-devenv-husky&no-git",
    ].forEach((search) => {
      const decoded = decodeRecipeBuilderUrl(new URLSearchParams(search));

      assert.isDefined(decoded.issue);
      assert.deepStrictEqual(decoded.initialValues.targets, []);
    });
  });

  it("uses create flag names and omits default configuration flags", () => {
    const params = encodeRecipeBuilderUrl({
      ...fullStackRecipeFixture,
      config: {
        ...fullStackRecipeFixture.config,
        runtime: { _tag: "bun" },
        typescript: "6",
        monorepo: "turbo",
        lint: "biome",
        format: "biome",
        test: "vitest",
      },
      gitEnabled: false,
    });

    assert.strictEqual(params.get("name"), fullStackRecipeFixture.config.name);
    assert.isNotEmpty(params.getAll("target"));
    assert.strictEqual(params.has("runtime"), false);
    assert.strictEqual(params.has("package-manager"), false);
    assert.strictEqual(params.has("no-git"), true);
  });

  it("hydrates a valid project-name-only URL", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams("?name=shared-recipe"),
    );

    assert.isUndefined(decoded.issue);
    assert.strictEqual(decoded.initialValues.config.name, "shared-recipe");
  });

  it("uses the default TypeScript version for Nx shared links when omitted", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams("?name=shared-recipe&monorepo=nx"),
    );

    assert.isUndefined(decoded.issue);
    assert.strictEqual(decoded.initialValues.config.monorepo, "nx");
    assert.strictEqual(decoded.initialValues.config.typescript, "7");
  });

  it("round trips the database provider outside editable targets", () => {
    const encoded = encodeRecipeBuilderUrl({
      ...fullStackRecipeFixture,
      databaseTarget: Schema.decodeSync(RecipeTargetString)(
        "package-db/db:package-db-sqlite",
      ),
    });
    const decoded = decodeRecipeBuilderUrl(encoded);

    assert.isUndefined(decoded.issue);
    assert.deepEqual(
      decoded.initialValues.databaseTarget?.modules.map(String),
      ["package-db-sqlite"],
    );
    assert.strictEqual(
      decoded.initialValues.targets.some(
        (target) => target.kind === "package-db" && target.name === "db",
      ),
      false,
    );
    assert.include(encoded.getAll("target"), "package-db/db:package-db-sqlite");
  });

  it("upgrades a legacy Postgres link without leaving a duplicate database target", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams(
        "?name=shared-recipe&target=package%2Fdb%3Apackage-db-postgres",
      ),
    );

    assert.isUndefined(decoded.issue);
    assert.deepEqual(
      decoded.initialValues.databaseTarget?.modules.map(String),
      ["package-db-postgres"],
    );
    assert.deepEqual(decoded.initialValues.targets, []);
    assert.deepEqual(
      encodeRecipeBuilderUrl(decoded.initialValues).getAll("target"),
      ["package-db/db:package-db-postgres"],
    );
  });

  it("merges the legacy database provider with additional modules on the new target", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams(
        "?name=shared-recipe&target=package/db:package-db-postgres&target=package-db/db:package-db-postgres,package-db-todo-repository",
      ),
    );

    assert.isUndefined(decoded.issue);
    assert.deepEqual(
      decoded.initialValues.databaseTarget?.modules.map(String),
      ["package-db-postgres"],
    );
    assert.deepEqual(
      encodeRecipeBuilderUrl(decoded.initialValues).getAll("target"),
      ["package-db/db:package-db-todo-repository,package-db-postgres"],
    );
  });

  it("keeps provider modules on targets outside the database selector", () => {
    const decoded = decodeRecipeBuilderUrl(
      new URLSearchParams(
        "?name=shared-recipe&target=package-db%2Fother%3Apackage-db-postgres",
      ),
    );

    assert.isUndefined(decoded.issue);
    assert.isUndefined(decoded.initialValues.databaseTarget);
    assert.deepEqual(
      encodeRecipeBuilderUrl(decoded.initialValues).getAll("target"),
      ["package-db/other:package-db-postgres"],
    );
  });

  describe("catalog parameters", () => {
    const ext = "https://ext.example.test/v1.json";
    const extSource = Schema.decodeSync(CustomCatalogSource)({
      name: "ext",
      url: ext,
    });
    const decode = (...catalogs: ReadonlyArray<string>) =>
      decodeRecipeBuilderUrl(
        new URLSearchParams([
          ["name", "catalog-app"],
          ...catalogs.map((value) => ["catalog", value] as [string, string]),
        ]),
      );

    it("uses the official catalog when a link names none", () => {
      const decoded = decode();

      assert.isUndefined(decoded.issue);
      assert.isUndefined(decoded.initialValues.config.catalogs);
    });

    it("stores an explicit official-only link as the default set", () => {
      const decoded = decode("official");

      assert.isUndefined(decoded.issue);
      assert.isUndefined(decoded.initialValues.config.catalogs);
      assert.deepStrictEqual(
        encodeRecipeBuilderUrl(decoded.initialValues).getAll("catalog"),
        [],
      );
    });

    it("round trips a custom catalog beside the official one in order", () => {
      const decoded = decode(`ext=${ext}`, "official");

      assert.isUndefined(decoded.issue);
      assert.deepStrictEqual(decoded.initialValues.config.catalogs, [
        extSource,
        { name: "official" },
      ]);
      assert.deepStrictEqual(
        encodeRecipeBuilderUrl(decoded.initialValues).getAll("catalog"),
        [`ext=${ext}`, "official"],
      );
    });

    it("splits a catalog parameter at the first equals sign", () => {
      const url = `${ext}?channel=beta`;
      const { catalogs } = decode("official", `ext=${url}`).initialValues
        .config;

      const custom = catalogs?.find((source) => source.name === "ext");
      assert.strictEqual(
        custom && "url" in custom ? custom.url : undefined,
        url,
      );
    });

    it("round trips a link without the official catalog", () => {
      const decoded = decode(`ext=${ext}`);

      assert.isUndefined(decoded.issue);
      assert.deepStrictEqual(decoded.initialValues.config.catalogs, [
        extSource,
      ]);
      assert.deepStrictEqual(
        encodeRecipeBuilderUrl(decoded.initialValues).getAll("catalog"),
        [`ext=${ext}`],
      );
    });

    it("keeps explicit configuration in a custom-only link", () => {
      const decoded = decode(`ext=${ext}`);
      const encoded = encodeRecipeBuilderUrl({
        ...decoded.initialValues,
        config: { ...decoded.initialValues.config, lint: "biome" },
        gitEnabled: false,
      });

      assert.strictEqual(encoded.get("lint"), "biome");
      assert.strictEqual(encoded.has("no-git"), true);
    });

    it.each([
      ["a bare custom name", ["official", "ext"]],
      ["an official URL", ["official=https://x.example.test/v1.json"]],
    ])(
      "should refuse the link when a catalog parameter is %s",
      (_label, catalogs) => {
        const decoded = decode(...catalogs);

        assert.isDefined(decoded.issue);
        assert.match(decoded.issue, /invalid catalogs/u);
      },
    );
  });
});

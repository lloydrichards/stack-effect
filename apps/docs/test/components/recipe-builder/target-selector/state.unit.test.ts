import { assert, describe, expect, it } from "@effect/vitest";
import { TargetIdentity, TargetKind } from "@repo/domain/Catalog";
import { Schema } from "effect";
import type { SupportSelection } from "../../../../app/components/recipe-builder/form";
import {
  buildModuleRelationshipNodes,
  nextTargetName,
  moduleRequiresCapability,
  removeModuleSupportSelections,
  removeTargetAndDependencies,
  retainCatalogSupportSelections,
  toggleTargetModule,
} from "../../../../app/components/recipe-builder/target-selector/state";
import {
  CatalogModule,
  RecipeBuilderCatalog,
} from "../../../../app/workers/recipe-builder/domain";
import {
  clientModuleFixture,
  clientTargetFixture,
  recipeCatalogFixture,
  serverTargetFixture,
} from "../recipe-fixtures";

const makeCatalogModule = Schema.decodeUnknownSync(CatalogModule);
const makeBuilderCatalog = Schema.decodeUnknownSync(RecipeBuilderCatalog);

const childModuleFixture = makeCatalogModule({
  id: "client-child",
  title: "Client child",
  description: "Required child module",
  visibility: "internal",
  dependencies: [],
  implies: [],
  children: [{ requirement: "optional", moduleId: "client-leaf" }],
});

const leafModuleFixture = makeCatalogModule({
  id: "client-leaf",
  title: "Client leaf",
  description: "Nested optional module",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

const parentModuleFixture = makeCatalogModule({
  id: "client-parent",
  title: "Client parent",
  description: "Parent module with nested support",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [{ requirement: "required", moduleId: "client-child" }],
});

const unrelatedModuleFixture = makeCatalogModule({
  id: "client-unrelated",
  title: "Unrelated client module",
  description: "A separate support selection",
  visibility: "public",
  dependencies: [],
  implies: [],
  children: [],
});

describe("recipe builder state", () => {
  it("should find a required capability through module dependencies", () => {
    const repository = makeCatalogModule({
      id: "package-db-todo-repository",
      title: "Todo repository",
      description: "Persistent todos",
      visibility: "internal",
      dependencies: [
        {
          _tag: "required-capability",
          target: { kind: "package-db", name: "db" },
          capability: "db-sql",
        },
      ],
      implies: [],
      children: [],
    });

    const serverTodo = makeCatalogModule({
      id: "server-http-api-todos",
      title: "Todo Endpoints (HTTP API)",
      description: "Todo endpoints",
      visibility: "public",
      dependencies: [
        {
          _tag: "required-module",
          target: { kind: "package-db", name: "db" },
          moduleId: repository.id,
        },
      ],
      implies: [],
      children: [],
    });

    const clientTodo = makeCatalogModule({
      id: "client-react-http-api-todos",
      title: "Todo List",
      description: "Todo UI",
      visibility: "public",
      dependencies: [],
      implies: [{ targetKind: "server", moduleId: serverTodo.id }],
      children: [],
    });

    const catalog = makeBuilderCatalog({
      ...recipeCatalogFixture,
      targetModules: [
        {
          owner: { kind: "client-react", name: "web" },
          modules: [clientTodo],
        },
        {
          owner: { kind: "server", name: "api" },
          modules: [serverTodo],
        },
        {
          owner: { kind: "package-db", name: "db" },
          modules: [repository],
        },
      ],
    });

    assert.strictEqual(
      moduleRequiresCapability(
        clientTodo,
        { kind: "client-react", name: "web" },
        { capability: "db-sql", target: { kind: "package-db", name: "db" } },
        catalog,
      ),
      true,
    );
  });

  it("should omit configuration children when building root dependency relationships", () => {
    assert.deepStrictEqual(
      buildModuleRelationshipNodes(
        parentModuleFixture,
        { kind: "client-react", name: "web" },
        makeBuilderCatalog({
          ...recipeCatalogFixture,
          targetModules: [
            ...recipeCatalogFixture.targetModules,
            {
              owner: { kind: "client-react", name: "web" },
              modules: [
                parentModuleFixture,
                childModuleFixture,
                leafModuleFixture,
              ],
            },
          ],
        }),
      ),
      [],
    );
  });

  it("should retain nested configuration when it belongs to a required dependency", () => {
    const rootWithDependency = makeCatalogModule({
      ...unrelatedModuleFixture,
      dependencies: [
        {
          _tag: "required-module",
          target: { kind: "client-react", name: "nested-web" },
          moduleId: childModuleFixture.id,
        },
      ],
    });

    expect(
      buildModuleRelationshipNodes(
        rootWithDependency,
        { kind: "server", name: "api" },
        makeBuilderCatalog({
          ...recipeCatalogFixture,
          targetModules: [
            ...recipeCatalogFixture.targetModules,
            {
              owner: { kind: "client-react", name: "nested-web" },
              modules: [childModuleFixture, leafModuleFixture],
            },
          ],
        }),
      ),
    ).toMatchObject([
      {
        module: { id: "client-child" },
        requirement: "required",
        children: [
          {
            module: { id: "client-leaf" },
            requirement: "optional",
          },
        ],
      },
    ]);
  });

  it("should add the implied target when selecting a cross-target module", () => {
    const result = toggleTargetModule(
      [clientTargetFixture],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    assert.deepStrictEqual(result, [
      {
        ...clientTargetFixture,
        modules: ["config-typescript-vite", "client-react-http-api"],
      },
      {
        id: "implied-server-1",
        kind: "server",
        name: "",
        modules: ["server-http-api"],
        requirements: [
          {
            sourceTargetId: "client-1",
            sourceModuleId: "client-react-http-api",
            moduleId: "server-http-api",
            addedModule: true,
          },
        ],
        addedByDependency: true,
      },
    ]);
  });

  it("adds two implied modules to one new target in declaration order", () => {
    const module = makeCatalogModule({
      ...clientModuleFixture,
      implies: [
        { targetKind: "server", moduleId: "server-http-api" },
        { targetKind: "server", moduleId: "server-http-api-todos" },
      ],
    });

    const targets = [clientTargetFixture];

    const result = toggleTargetModule(
      targets,
      clientTargetFixture,
      module,
      [module],
      recipeCatalogFixture,
      () => 1,
    );

    assert.deepStrictEqual(targets, [clientTargetFixture]);
    expect(result.filter(({ kind }) => kind === "server")).toMatchObject([
      {
        id: "implied-server-1",
        modules: ["server-http-api", "server-http-api-todos"],
        requirements: [
          { moduleId: "server-http-api", addedModule: true },
          { moduleId: "server-http-api-todos", addedModule: true },
        ],
      },
    ]);
  });

  it("should preserve an implied module when another source still requires it", () => {
    const secondClient = {
      ...clientTargetFixture,
      id: "client-2",
      name: "web-2",
    };

    const firstSelection = toggleTargetModule(
      [clientTargetFixture, secondClient],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    const bothSelections = toggleTargetModule(
      firstSelection,
      secondClient,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 2,
    );

    const result = toggleTargetModule(
      bothSelections,
      {
        ...clientTargetFixture,
        modules: ["config-typescript-vite", "client-react-http-api"],
      },
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 3,
    );

    assert.deepStrictEqual(result, [
      clientTargetFixture,
      {
        ...secondClient,
        modules: ["config-typescript-vite", "client-react-http-api"],
      },
      {
        id: "implied-server-1",
        kind: "server",
        name: "",
        modules: ["server-http-api"],
        requirements: [
          {
            sourceTargetId: "client-2",
            sourceModuleId: "client-react-http-api",
            moduleId: "server-http-api",
            addedModule: true,
          },
        ],
        addedByDependency: true,
      },
    ]);
  });

  it("should remove a dependency-created target when its source module is deselected", () => {
    const selected = toggleTargetModule(
      [clientTargetFixture],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    const selectedClient = selected.find(
      (target) => target.id === clientTargetFixture.id,
    );

    assert.isDefined(selectedClient);

    assert.deepStrictEqual(
      toggleTargetModule(
        selected,
        selectedClient,
        clientModuleFixture,
        [clientModuleFixture],
        recipeCatalogFixture,
        () => 2,
      ),
      [clientTargetFixture],
    );
  });

  it("should preserve a manually selected module when its implication is removed", () => {
    const selected = toggleTargetModule(
      [clientTargetFixture, serverTargetFixture],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    const selectedClient = selected.find(
      (target) => target.id === clientTargetFixture.id,
    );

    assert.isDefined(selectedClient);

    const result = toggleTargetModule(
      selected,
      selectedClient,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 2,
    );

    assert.deepStrictEqual(
      result.find((target) => target.id === serverTargetFixture.id)?.modules,
      ["server-http-api"],
    );
  });

  it("should remove downstream implied targets when their source target is removed", () => {
    const selected = toggleTargetModule(
      [clientTargetFixture],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    assert.deepStrictEqual(
      removeTargetAndDependencies(selected, clientTargetFixture.id),
      [],
    );
  });

  it("should remove the upstream source module when its implied target is removed", () => {
    const selected = toggleTargetModule(
      [clientTargetFixture],
      clientTargetFixture,
      clientModuleFixture,
      [clientModuleFixture],
      recipeCatalogFixture,
      () => 1,
    );

    assert.deepStrictEqual(
      removeTargetAndDependencies(selected, "implied-server-1"),
      [clientTargetFixture],
    );
  });

  it("should remove nested support selections when their parent module is deselected", () => {
    const modules = [
      parentModuleFixture,
      childModuleFixture,
      leafModuleFixture,
      unrelatedModuleFixture,
    ];

    const selections: ReadonlyArray<SupportSelection> = [
      {
        owner: { kind: "client-react", name: "web" },
        parentId: parentModuleFixture.id,
        selected: ["client-child"],
      },
      {
        owner: { kind: "client-react", name: "web" },
        parentId: childModuleFixture.id,
        selected: ["client-leaf"],
      },
      {
        owner: { kind: "client-react", name: "web" },
        parentId: unrelatedModuleFixture.id,
        selected: [],
      },
    ];

    assert.deepStrictEqual(
      removeModuleSupportSelections(
        selections,
        clientTargetFixture,
        parentModuleFixture,
        modules,
      ),
      [
        {
          owner: { kind: "client-react", name: "web" },
          parentId: unrelatedModuleFixture.id,
          selected: [],
        },
      ],
    );
  });

  it("should remove cyclic descendant selections when malformed catalog children form a cycle", () => {
    const cyclicParent = makeCatalogModule({
      ...parentModuleFixture,
      children: [{ requirement: "required", moduleId: "client-child" }],
    });

    const cyclicChild = makeCatalogModule({
      ...childModuleFixture,
      children: [{ requirement: "required", moduleId: "client-parent" }],
    });

    const modules = [cyclicParent, cyclicChild];

    const selections: ReadonlyArray<SupportSelection> = modules.map(
      (parent) => ({
        owner: { kind: "client-react", name: "web" },
        parentId: parent.id,
        selected: [],
      }),
    );

    assert.deepStrictEqual(
      removeModuleSupportSelections(
        selections,
        clientTargetFixture,
        cyclicParent,
        modules,
      ),
      [],
    );
  });

  it.each(["server-api-2", "Server API 2", "server-api-2/admin"])(
    "skips a folder that overlaps another app named %s",
    (name) => {
      const definition = recipeCatalogFixture.targets.find(
        ({ kind }) => kind === "server",
      );

      assert.isDefined(definition);

      const next = nextTargetName(
        definition,
        [
          { kind: "server", name: "" },
          { kind: "cloudflare-worker", name },
        ],
        recipeCatalogFixture.targets,
      );

      assert.strictEqual(next, "server-api-3");
    },
  );

  it("uses the default client folder as the base for a second client", () => {
    const definition = recipeCatalogFixture.targets.find(
      (target) => target.kind === "client-react",
    );

    assert.isDefined(definition);
    const defaultClient = { ...definition, defaultName: "" };

    assert.strictEqual(
      nextTargetName(
        defaultClient,
        [{ ...clientTargetFixture, name: "" }],
        [defaultClient],
      ),
      "client-2",
    );
  });

  it("uses a canonical suffix when the catalog default package name is taken", () => {
    const definition = {
      kind: TargetKind.make("package"),
      defaultName: "Shared Package",
    };

    assert.strictEqual(
      nextTargetName(
        definition,
        [{ kind: "package", name: "shared-package" }],
        [definition],
      ),
      "shared-package-2",
    );
  });

  it("should fill the first available suffix when default target names have a gap", () => {
    const definition = recipeCatalogFixture.targets.find(
      (target) => target.kind === "client-react",
    );

    assert.isDefined(definition);

    assert.strictEqual(
      nextTargetName(
        definition,
        [
          clientTargetFixture,
          { ...clientTargetFixture, name: "client-web-2" },
          { ...clientTargetFixture, name: "client-web-4" },
        ],
        recipeCatalogFixture.targets,
      ),
      "client-web-3",
    );
  });
});

describe("retainCatalogSupportSelections", () => {
  const owner = { kind: "package", name: "support" };

  const catalogWith = (modules: ReadonlyArray<CatalogModule>) => ({
    targetModules: [
      {
        owner: new TargetIdentity({
          kind: TargetKind.make("package"),
          name: "support",
        }),
        modules,
      },
    ],
  });

  const selection: SupportSelection = {
    owner,
    parentId: childModuleFixture.id,
    selected: [leafModuleFixture.id],
  };

  it("should return the original selections by identity when the catalog still resolves every selection", () => {
    const selections = [selection];

    const result = retainCatalogSupportSelections(
      selections,
      catalogWith([childModuleFixture, leafModuleFixture]),
    );

    assert.strictEqual(result.selections, selections);
    assert.deepStrictEqual(result.removedModules, []);
  });

  it("should drop a selection when its support target left with its catalog", () => {
    const result = retainCatalogSupportSelections([selection], {
      targetModules: [],
    });

    assert.deepStrictEqual(result.selections, []);
    assert.deepStrictEqual(result.removedModules, [leafModuleFixture.id]);
  });

  it("should drop a selection when its parent module is no longer provided", () => {
    const result = retainCatalogSupportSelections(
      [selection],
      catalogWith([leafModuleFixture]),
    );

    assert.deepStrictEqual(result.selections, []);
    assert.deepStrictEqual(result.removedModules, [leafModuleFixture.id]);
  });

  it("should remove only the optional modules when the catalog lost some of them", () => {
    const result = retainCatalogSupportSelections(
      [selection],
      catalogWith([childModuleFixture]),
    );

    assert.deepStrictEqual(result.selections, [{ ...selection, selected: [] }]);
    assert.deepStrictEqual(result.removedModules, [leafModuleFixture.id]);
  });
});

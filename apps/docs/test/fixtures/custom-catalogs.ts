import { V1_INTERPRETER_CAPABILITIES } from "@repo/catalog/Protocol";
import {
  CatalogDocument,
  type ModuleDefinition,
  ModuleId,
  ModuleCategory,
  ModuleCapability,
  TargetIdentity,
  type TargetDefinition,
  TargetKind,
} from "@repo/domain/Catalog";
import { Schema } from "effect";

const file = (path: string, contents: string) => ({
  _tag: "file" as const,
  path,
  contents,
});

const target = (
  kind: string,
  contributions: TargetDefinition["contributions"] = [],
): TargetDefinition => ({
  kind: TargetKind.make(kind),
  title: `${kind} target`,
  description: `The ${kind} target`,
  defaultName: kind === "workspace" ? undefined : kind,
  contributions,
});

const module = (
  id: string,
  kind: string,
  contributions: ModuleDefinition["contributions"],
  extra: Partial<ModuleDefinition> = {},
): ModuleDefinition => ({
  id: ModuleId.make(id),
  title: `${id} module`,
  description: `The ${id} module`,
  supportedOn: [{ _tag: "kind", kind: TargetKind.make(kind) }],
  dependencies: [],
  contributions,
  ...extra,
});

const document = (
  catalogId: string,
  fragment: {
    readonly targets?: ReadonlyArray<TargetDefinition>;
    readonly modules?: ReadonlyArray<ModuleDefinition>;
    readonly requires?: ReadonlyArray<"official">;
  },
) =>
  Schema.encodeSync(Schema.fromJsonString(CatalogDocument))({
    formatVersion: 1,
    catalogId: Schema.NonEmptyString.make(catalogId),
    // Declared as the authoring package does, so validation matches published catalogs.
    requiredCapabilities: V1_INTERPRETER_CAPABILITIES,
    targets: fragment.targets ?? [],
    modules: fragment.modules ?? [],
    ...(fragment.requires ? { requires: fragment.requires } : {}),
  });

/**
 * Controlled catalogs for the catalog source decision: `ext` extends the
 * official server target, `acme` stands alone with its own workspace, and
 * `clash` collides with `acme`.
 */
export const customCatalogDocuments = {
  ext: document("ext", {
    requires: ["official"],
    modules: [
      module("ext-auth", "server", [
        file(
          "{{stack:targetPath}}/src/ext-auth.ts",
          "export const extAuth = true;\n",
        ),
      ]),
    ],
  }),
  stack: document("stack", {
    requires: ["official"],
    modules: [
      module(
        "multi-api",
        "workspace",
        [
          file(
            "roles.txt",
            "{{stack:dependencyPackage=multi-api/orders}} {{stack:dependencyPackage=multi-api/billing}}",
          ),
        ],
        {
          categories: [ModuleCategory.make("preset")],
          dependencies: ["orders", "billing", "reporting"].map((role) => ({
            _tag: "required-target" as const,
            identity: new TargetIdentity({
              kind: TargetKind.make("server"),
              name: role === "reporting" ? "orders" : role,
            }),
            role,
          })),
        },
      ),
    ],
  }),
  project: document("project", {
    targets: [
      target("workspace"),
      {
        ...target("data", [
          file(
            "{{stack:targetPath}}/package.json",
            '{"name":"{{stack:packageName}}"}',
          ),
        ]),
        placement: { root: "packages", defaultDirectory: "data-store" },
      },
    ],
    modules: [
      module(
        "project-local-data",
        "data",
        [file("{{stack:targetPath}}/records.txt", "records")],
        {
          provides: [ModuleCapability.make("records")],
          projectDatabase: {
            title: "Local records",
            capability: ModuleCapability.make("records"),
            target: new TargetIdentity({
              kind: TargetKind.make("data"),
              name: "",
            }),
          },
        },
      ),
      module("project-check", "workspace", [file("check.txt", "lint")], {
        categories: [ModuleCategory.make("lint")],
        configurationValue: "check",
        configurationDefaults: ["bun", "node", "deno"],
      }),
    ],
  }),
  acme: document("acme", {
    targets: [
      target("workspace", [file("README.md", "# Acme workspace\n")]),
      target("api", [
        file(
          "{{stack:targetPath}}/src/index.ts",
          "export const api = 'acme';\n",
        ),
      ]),
    ],
    modules: [
      module("acme-api-rest", "api", [
        file("{{stack:targetPath}}/src/rest.ts", "export const rest = true;\n"),
      ]),
    ],
  }),
  clash: document("clash", {
    targets: [target("api")],
  }),
} as const;

export type CustomCatalogName = keyof typeof customCatalogDocuments;

/**
 * Compatible revisions served while the registry fixture is in "revised"
 * mode: `acme` renames its API target and changes the file it contributes.
 */
export const revisedCustomCatalogDocuments = {
  acme: document("acme", {
    targets: [
      target("workspace", [file("README.md", "# Acme workspace\n")]),
      {
        ...target("api", [
          file(
            "{{stack:targetPath}}/src/index.ts",
            "export const api = 'acme revised';\n",
          ),
        ]),
        title: "api target revised",
      },
    ],
    modules: [
      module("acme-api-rest", "api", [
        file("{{stack:targetPath}}/src/rest.ts", "export const rest = true;\n"),
      ]),
    ],
  }),
} satisfies Partial<Record<CustomCatalogName, string>>;

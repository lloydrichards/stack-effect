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
    // oxlint-disable-next-line anti-slop/no-conditional-empty-object-spread -- Keep standalone catalog fixtures free of the requires key.
    ...(fragment.requires ? { requires: fragment.requires } : {}),
  });

const reportOutput = new TargetIdentity({
  kind: TargetKind.make("output"),
  name: "results",
});

const outputFormat = ModuleCapability.make("output-format");
const reportPolicy = ModuleCapability.make("report-policy");
const documentRendering = ModuleCapability.make("document-rendering");
const documentCompression = ModuleCapability.make("document-compression");

const reportDatabase = (
  kind: string,
  provider: string,
  providerTitle: string,
  feature: string,
  featureTitle: string,
) => {
  const owner = new TargetIdentity({ kind: TargetKind.make(kind), name: kind });
  const capability = ModuleCapability.make(kind);

  return [
    module(provider, kind, [], {
      title: providerTitle,
      provides: [capability],
      projectDatabase: { title: providerTitle, capability, target: owner },
    }),
    module(feature, "report", [], {
      title: featureTitle,
      dependencies: [
        { _tag: "required-capability", target: owner, capability },
      ],
    }),
  ];
};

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
      module("stack-related-api", "server", [], {
        dependencies: [
          {
            _tag: "required-target",
            identity: new TargetIdentity({
              kind: TargetKind.make("server"),
              name: "api",
            }),
            role: "upstream",
          },
        ],
      }),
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
      module("project-oxlint", "workspace", [file("oxlint.txt", "lint")], {
        categories: [ModuleCategory.make("lint")],
        configurationValue: "oxlint",
      }),
    ],
  }),
  renderer: document("renderer", {
    targets: [
      target("workspace"),
      {
        ...target("page"),
        requiredModules: [ModuleId.make("page-content")],
      },
    ],
    modules: [
      module("page-content", "page", [], {
        visibility: "internal",
        dependencies: [
          {
            _tag: "required-capability",
            target: "self",
            capability: ModuleCapability.make("output-format"),
          },
        ],
      }),
      module(
        "page-html",
        "page",
        [file("{{stack:targetPath}}/index.html", "<h1>Hello</h1>")],
        {
          title: "HTML",
          provides: [ModuleCapability.make("output-format")],
        },
      ),
      module(
        "page-text",
        "page",
        [file("{{stack:targetPath}}/index.txt", "Hello")],
        {
          title: "Plain text",
          provides: [ModuleCapability.make("output-format")],
        },
      ),
      module(
        "page-styles",
        "page",
        [file("{{stack:targetPath}}/style.css", "body {}")],
        {
          title: "Styles",
          dependencies: [
            {
              _tag: "required-module",
              target: "self",
              moduleId: ModuleId.make("page-html"),
            },
          ],
        },
      ),
      module(
        "page-notes",
        "page",
        [file("{{stack:targetPath}}/notes.md", "# Notes")],
        { title: "Notes" },
      ),
    ],
  }),
  "provider-flow": document("provider-flow", {
    targets: [
      target("workspace"),
      target("report"),
      target("output"),
      target("records"),
      target("archive"),
      target("document"),
    ],
    modules: [
      module("report-export", "report", [], {
        title: "Export Report",
        dependencies: [
          {
            _tag: "required-capability",
            target: reportOutput,
            capability: outputFormat,
          },
        ],
      }),
      module("report-pin-html", "report", [], {
        title: "Pin HTML Export",
        dependencies: [
          {
            _tag: "required-module",
            target: reportOutput,
            moduleId: ModuleId.make("output-html"),
          },
        ],
      }),
      module("output-html", "output", [], {
        title: "HTML Export",
        provides: [outputFormat],
      }),
      module("output-text", "output", [], {
        title: "Plain-text Export",
        provides: [outputFormat],
      }),
      module("output-node", "output", [], {
        title: "Node-only Export",
        provides: [outputFormat],
        supportedRuntimes: ["node"],
      }),
      module("report-policy", "report", [], {
        title: "Apply Report Policy",
        dependencies: [
          {
            _tag: "required-capability",
            target: new TargetIdentity({
              kind: TargetKind.make("workspace"),
              name: "",
            }),
            capability: reportPolicy,
          },
        ],
      }),
      module("workspace-report-summary", "workspace", [], {
        title: "Report summary",
      }),
      module("workspace-policy-local", "workspace", [], {
        title: "Local report policy",
        provides: [reportPolicy],
      }),
      module("workspace-policy-central", "workspace", [], {
        title: "Central report policy",
        provides: [reportPolicy],
      }),
      module("report-pin-records", "report", [], {
        title: "Pin cached records",
        dependencies: [
          {
            _tag: "required-module",
            target: new TargetIdentity({
              kind: TargetKind.make("records"),
              name: "records",
            }),
            moduleId: ModuleId.make("records-cached"),
          },
        ],
      }),
      module("records-cached", "records", [], {
        title: "Cached records",
        provides: [ModuleCapability.make("records")],
      }),
      module("records-node", "records", [], {
        title: "Node records",
        supportedRuntimes: ["node"],
        provides: [ModuleCapability.make("records")],
        projectDatabase: {
          title: "Node records",
          capability: ModuleCapability.make("records"),
          target: new TargetIdentity({
            kind: TargetKind.make("records"),
            name: "records",
          }),
        },
      }),
      module("document-export", "document", [], {
        title: "Export Document",
        dependencies: [documentRendering, documentCompression].map(
          (capability) => ({
            _tag: "required-capability" as const,
            target: "self" as const,
            capability,
          }),
        ),
      }),
      module("document-renderer", "document", [], {
        title: "Standalone renderer",
        provides: [documentRendering],
      }),
      module("document-compressor", "document", [], {
        title: "Standalone compressor",
        provides: [documentCompression],
      }),
      module("document-combined", "document", [], {
        title: "Combined processor",
        provides: [documentRendering, documentCompression],
      }),
      ...reportDatabase(
        "records",
        "records-local",
        "Local records",
        "report-collect",
        "Collect Records",
      ),
      ...reportDatabase(
        "archive",
        "archive-storage",
        "Archive storage",
        "report-archive",
        "Generate Archive",
      ),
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

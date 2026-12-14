import { defineModules } from "@stack-effect/author/Define";
import { templates } from "@stack-effect/author/Template";

const template = templates(new URL("./templates/", import.meta.url));

export const acmeModules = defineModules(import.meta.url, [
  {
    id: "acme-workspace-readme",
    title: "README",
    description: "Project README",
    visibility: "internal",
    supportedOn: [{ _tag: "kind", kind: "workspace" }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "README.md",
        contents: template("./workspace/README.md"),
      },
    ],
  },
  {
    id: "acme-app-greeting",
    title: "Greeting",
    description: "Logs a greeting on start",
    supportedOn: [{ _tag: "kind", kind: "app" }],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "workspace", name: "" },
        moduleId: "acme-workspace-readme",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/greeting.ts",
        contents: template("./app/src/greeting.ts"),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "greet",
        value:
          "{{stack:#if runtime=bun}}bun{{stack:/if}}{{stack:#if runtime=node}}node{{stack:/if}} src/greeting.ts",
      },
    ],
  },
]);

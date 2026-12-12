import { defineModules, envExample } from "@repo/authoring/Define";
import { templates } from "@repo/authoring/Template";
import { EFFECT_VERSION } from "../dependencies";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { mcp, workspaceGuide } from "../workspaceGuides";

const template = templates(new URL("../../templates/", import.meta.url));

const mcpServerKind = "server-mcp";

const aiTarget = {
  kind: "package-ai",
  name: "ai",
};

const workshopEffectApis = workspaceEffectApis(
  "mcp-workshop-tools",
  "Workshop Tools Effect APIs",
  ["@effect/platform-bun/BunStdio", "effect/ai/McpSchema"],
);

const checklistEffectApis = workspaceEffectApis(
  "mcp-skill-workshop-checklist",
  "Workshop Checklist Effect APIs",
  ["effect/ai/Skill"],
);

const workshopToolsGuide = workspaceGuide(
  mcp,
  "mcp-workshop-tools",
  "Workshop Tools Guide",
  "./mcp-workshop-tools/mcp.md",
);

const briefingGuide = workspaceGuide(
  mcp,
  "mcp-workshop-briefing",
  "Workshop Briefing Guide",
  "./mcp-prompt-briefing/mcp.md",
);

export const mcpModules = defineModules(import.meta.url, [
  workshopToolsGuide.module,
  briefingGuide.module,
  workshopEffectApis.module,
  checklistEffectApis.module,
  {
    id: "mcp-tools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Tool Publishing",
    description: "Expose Effect AI toolkits through the MCP server",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [],
    children: [
      {
        moduleId: "mcp-toolkit-datetime",
        requirement: "optional",
      },
      {
        moduleId: "mcp-toolkit-math",
        requirement: "optional",
      },
      {
        moduleId: "mcp-workshop-tools",
        requirement: "optional",
      },
    ],
    contributions: [],
  },
  {
    id: "mcp-toolkit-datetime",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Date and Time Toolkit",
    description: "Expose the shared date and time toolkit through MCP",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: aiTarget,
        moduleId: "package-ai-toolkit-datetime",
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/ai",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument:
          "McpServer.toolkit(DateTimeToolkit).pipe(Layer.provide(DateTimeToolkitHandlers))",
        import: {
          moduleSpecifier: "@repo/ai/DateTimeToolkit",
          namedImports: ["DateTimeToolkit", "DateTimeToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "mcp-toolkit-math",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Math Toolkit",
    description: "Expose the shared deterministic math toolkit through MCP",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: aiTarget,
        moduleId: "package-ai-toolkit-math",
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/ai",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument:
          "McpServer.toolkit(MathToolkit).pipe(Layer.provide(MathToolkitHandlers))",
        import: {
          moduleSpecifier: "@repo/ai/MathToolkit",
          namedImports: ["MathToolkit", "MathToolkitHandlers"],
        },
      },
    ],
  },
  {
    id: "mcp-workshop-tools",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Workshop Tools",
    description:
      "Publish a time-zone-aware schedule and serve the workshop handout while it is available",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [
      workshopEffectApis.dependency,
      workshopToolsGuide.dependency,
    ],
    contributions: [
      envExample(
        "MCP_URL",
        "Workshop schedule MCP endpoint.",
        "http://localhost:9009/mcp",
      ),
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "scripts",
        name: "workshop:schedule",
        value:
          "{{stack:#if runtime=bun}}bun run src/clients/WorkshopSchedule.ts{{stack:/if}}{{stack:#if runtime=node}}tsx src/clients/WorkshopSchedule.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --allow-env --allow-net src/clients/WorkshopSchedule.ts{{stack:/if}}",
      },
      ...[
        "src/clients/WorkshopSchedule.ts",
        "src/tools/WorkshopTools.ts",
        "workshop/handout.md",
      ].map((path) => ({
        _tag: "file" as const,
        path: `{{stack:targetPath}}/${path}`,
        contents: template(`./mcp-workshop-tools/${path}`),
        conflictOnModify: true,
      })),
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "WorkshopTools",
        import: {
          moduleSpecifier: "./tools/WorkshopTools",
          namedImports: ["WorkshopTools"],
        },
      },
    ],
  },
  {
    id: "mcp-prompts",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Prompt Publishing",
    description: "Add reusable prompt templates to the MCP server",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [],
    children: [
      {
        moduleId: "mcp-prompt-hello",
        requirement: "optional",
      },
      { moduleId: "mcp-prompt-briefing", requirement: "optional" },
    ],
    contributions: [],
  },
  {
    id: "mcp-prompt-hello",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Hello Prompt",
    description: "Example parameterized MCP greeting prompt",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-mcp-server-prompts",
      },
    ],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/prompts/HelloPrompt.ts",
        contents: template("./mcp-prompt-hello/src/prompts/HelloPrompt.ts"),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "HelloPrompt",
        import: {
          moduleSpecifier: "./prompts/HelloPrompt",
          namedImports: ["HelloPrompt"],
        },
      },
    ],
  },
  {
    id: "mcp-prompt-briefing",
    title: "Workshop Briefing Prompt",
    description:
      "Combine a selected prompt, primer resource, and remote calculator in one chat task",
    supportedRuntimes: ["bun", "node", "deno"],
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [
      briefingGuide.dependency,
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-toolkit-math",
      },
      {
        _tag: "required-module",
        target: "self",
        moduleId: "mcp-resource-primer",
      },
      {
        _tag: "required-module",
        target: { kind: "package", name: "domain" },
        moduleId: "domain-mcp-server-prompts",
      },
    ],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/prompts/BriefingPrompt.ts",
        contents: template(
          "./mcp-prompt-briefing/src/prompts/BriefingPrompt.ts",
        ),
      },
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "@repo/domain",
        value: "{{stack:workspaceDependency}}",
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "BriefingPrompt",
        import: {
          moduleSpecifier: "./prompts/BriefingPrompt",
          namedImports: ["BriefingPrompt"],
        },
      },
    ],
  },
  {
    id: "mcp-resources",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Resource Publishing",
    description: "Publish static and templated content through MCP",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [],
    children: [
      {
        moduleId: "mcp-resource-primer",
        requirement: "optional",
      },
    ],
    contributions: [],
  },
  {
    id: "mcp-resource-primer",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Primer Resource",
    description: "Example static text resource describing the generated server",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [],
    contributions: [
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/resources/PrimerResource.ts",
        contents: template(
          "./mcp-resource-primer/src/resources/PrimerResource.ts",
        ),
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "PrimerResource",
        import: {
          moduleSpecifier: "./resources/PrimerResource",
          namedImports: ["PrimerResource"],
        },
      },
    ],
  },
  {
    id: "mcp-skills",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Skill Publishing",
    description: "Publish agent skills through the MCP server",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [],
    children: [
      { moduleId: "mcp-skill-workshop-checklist", requirement: "optional" },
    ],
    contributions: [],
  },
  {
    id: "mcp-skill-workshop-checklist",
    supportedRuntimes: ["bun", "node", "deno"],
    title: "Workshop Checklist Skill",
    description:
      "Teach an agent to prepare a materials checklist for a group workshop",
    supportedOn: [{ _tag: "kind", kind: mcpServerKind }],
    dependencies: [checklistEffectApis.dependency],
    contributions: [
      {
        _tag: "pkg-json-entry",
        path: "{{stack:targetPath}}/package.json",
        field: "dependencies",
        name: "effect",
        value: EFFECT_VERSION,
      },
      {
        _tag: "file",
        path: "{{stack:targetPath}}/src/skills/WorkshopChecklistSkill.ts",
        contents: template(
          "./mcp-skill-workshop-checklist/src/skills/WorkshopChecklistSkill.ts",
        ),
        conflictOnModify: true,
      },
      {
        _tag: "ts-call-arg",
        path: "{{stack:targetPath}}/src/index.ts",
        targetVariable: "McpCapabilities",
        functionName: "Layer.mergeAll",
        argument: "WorkshopChecklistSkill",
        import: {
          moduleSpecifier: "./skills/WorkshopChecklistSkill",
          namedImports: ["WorkshopChecklistSkill"],
        },
      },
    ],
  },
]);

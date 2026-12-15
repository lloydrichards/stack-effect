import * as Catalog from "@stack-effect/author";
import { Effect } from "effect";
import { EFFECT_VERSION } from "../dependencies";
import * as Targets from "../targetRegistry";
import { workspaceEffectApis } from "../workspaceEffectApis";
import { mcp, workspaceGuide } from "../workspaceGuides";
import * as Domain from "./domain";
import * as Packages from "./packages";

const pkg = Catalog.packageJson(Catalog.targetPath("package.json"));

const aiTarget = Targets.AiPackage.named("ai");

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

const WorkshopToolsGuide = Catalog.module(
  workshopToolsGuide.id,
  workshopToolsGuide.options,
);

const BriefingGuide = Catalog.module(briefingGuide.id, briefingGuide.options);

const WorkshopEffectApis = Catalog.module(
  workshopEffectApis.id,
  workshopEffectApis.options,
);

const ChecklistEffectApis = Catalog.module(
  checklistEffectApis.id,
  checklistEffectApis.options,
);

const Tools = Catalog.module("mcp-tools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Tool Publishing",
  description: "Expose Effect AI toolkits through the MCP server",
  on: [Targets.McpServer],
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
});

const ToolkitDatetime = Catalog.module("mcp-toolkit-datetime", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Date and Time Toolkit",
  description: "Expose the shared date and time toolkit through MCP",
  on: [Targets.McpServer],
  dependencies: [
    Catalog.requiresModule(Packages.AiToolkitDatetime, {
      on: aiTarget,
    }),
  ],
  contributions: [
    pkg.dependency("@repo/ai", Catalog.workspaceDependency),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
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
});

const ToolkitMath = Catalog.module("mcp-toolkit-math", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Math Toolkit",
  description: "Expose the shared deterministic math toolkit through MCP",
  on: [Targets.McpServer],
  dependencies: [
    Catalog.requiresModule(Packages.AiToolkitMath, {
      on: aiTarget,
    }),
  ],
  contributions: [
    pkg.dependency("@repo/ai", Catalog.workspaceDependency),
    {
      _tag: "ts-call-arg",
      path: Catalog.targetPath("src/index.ts"),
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
});

const WorkshopTools = Catalog.module("mcp-workshop-tools", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Workshop Tools",
  description:
    "Publish a time-zone-aware schedule and serve the workshop handout while it is available",
  on: [Targets.McpServer],
  dependencies: [workshopEffectApis.dependency, workshopToolsGuide.dependency],
  contributions: [
    Catalog.envExample("MCP_URL", {
      group: "MCP",
      value: "http://localhost:9009/mcp",
    }),
    pkg.dependency("effect", EFFECT_VERSION),
    pkg.script(
      "workshop:schedule",
      "{{stack:#if runtime=bun}}bun run src/clients/WorkshopSchedule.ts{{stack:/if}}{{stack:#if runtime=node}}tsx src/clients/WorkshopSchedule.ts{{stack:/if}}{{stack:#if runtime=deno}}deno run --allow-env --allow-net src/clients/WorkshopSchedule.ts{{stack:/if}}",
    ),
    ...[
      "src/clients/WorkshopSchedule.ts",
      "src/tools/WorkshopTools.ts",
      "workshop/handout.md",
    ].map((path) =>
      Catalog.copy(
        `templates/mcp-workshop-tools/${path}`,
        Catalog.targetPath(path),
        {
          conflictOnModify: true,
        },
      ),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./tools/WorkshopTools",
      name: "WorkshopTools",
    }),
  ],
});

const Prompts = Catalog.module("mcp-prompts", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Prompt Publishing",
  description: "Add reusable prompt templates to the MCP server",
  on: [Targets.McpServer],
  children: [
    {
      moduleId: "mcp-prompt-hello",
      requirement: "optional",
    },
    {
      moduleId: "mcp-prompt-briefing",
      requirement: "optional",
    },
  ],
});

const PromptHello = Catalog.module("mcp-prompt-hello", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Hello Prompt",
  description: "Example parameterized MCP greeting prompt",
  on: [Targets.McpServer],
  dependencies: [
    Catalog.requiresModule(Domain.McpServerPrompts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.copy(
      "templates/mcp-prompt-hello/src/prompts/HelloPrompt.ts",
      Catalog.targetPath("src/prompts/HelloPrompt.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./prompts/HelloPrompt",
      name: "HelloPrompt",
    }),
  ],
});

const ResourcePrimer = Catalog.module("mcp-resource-primer", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Primer Resource",
  description: "Example static text resource describing the generated server",
  on: [Targets.McpServer],
  contributions: [
    Catalog.copy(
      "templates/mcp-resource-primer/src/resources/PrimerResource.ts",
      Catalog.targetPath("src/resources/PrimerResource.ts"),
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./resources/PrimerResource",
      name: "PrimerResource",
    }),
  ],
});

const PromptBriefing = Catalog.module("mcp-prompt-briefing", {
  title: "Workshop Briefing Prompt",
  description:
    "Combine a selected prompt, primer resource, and remote calculator in one chat task",
  supportedRuntimes: ["bun", "node", "deno"],
  on: [Targets.McpServer],
  dependencies: [
    briefingGuide.dependency,
    Catalog.requiresModule(ToolkitMath),
    Catalog.requiresModule(ResourcePrimer),
    Catalog.requiresModule(Domain.McpServerPrompts, {
      on: Targets.Package.named("domain"),
    }),
  ],
  contributions: [
    Catalog.copy(
      "templates/mcp-prompt-briefing/src/prompts/BriefingPrompt.ts",
      Catalog.targetPath("src/prompts/BriefingPrompt.ts"),
    ),
    pkg.dependency("@repo/domain", Catalog.workspaceDependency),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./prompts/BriefingPrompt",
      name: "BriefingPrompt",
    }),
  ],
});

const Resources = Catalog.module("mcp-resources", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Resource Publishing",
  description: "Publish static and templated content through MCP",
  on: [Targets.McpServer],
  children: [
    {
      moduleId: "mcp-resource-primer",
      requirement: "optional",
    },
  ],
});

const Skills = Catalog.module("mcp-skills", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Skill Publishing",
  description: "Publish agent skills through the MCP server",
  on: [Targets.McpServer],
  children: [
    {
      moduleId: "mcp-skill-workshop-checklist",
      requirement: "optional",
    },
  ],
});

const SkillWorkshopChecklist = Catalog.module("mcp-skill-workshop-checklist", {
  supportedRuntimes: ["bun", "node", "deno"],
  title: "Workshop Checklist Skill",
  description:
    "Teach an agent to prepare a materials checklist for a group workshop",
  on: [Targets.McpServer],
  dependencies: [checklistEffectApis.dependency],
  contributions: [
    pkg.dependency("effect", EFFECT_VERSION),
    Catalog.copy(
      "templates/mcp-skill-workshop-checklist/src/skills/WorkshopChecklistSkill.ts",
      Catalog.targetPath("src/skills/WorkshopChecklistSkill.ts"),
      {
        conflictOnModify: true,
      },
    ),
    Catalog.mergeLayer(Catalog.targetPath("src/index.ts"), {
      into: "McpCapabilities",
      from: "./skills/WorkshopChecklistSkill",
      name: "WorkshopChecklistSkill",
    }),
  ],
});

export const mcpModules = Effect.gen(function* () {
  yield* WorkshopToolsGuide;
  yield* BriefingGuide;
  yield* WorkshopEffectApis;
  yield* ChecklistEffectApis;
  yield* Tools;
  yield* ToolkitDatetime;
  yield* ToolkitMath;
  yield* WorkshopTools;
  yield* Prompts;
  yield* PromptHello;
  yield* PromptBriefing;
  yield* Resources;
  yield* ResourcePrimer;
  yield* Skills;
  yield* SkillWorkshopChecklist;
});

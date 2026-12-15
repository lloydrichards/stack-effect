import { Workspace } from "./targetRegistry";
import { telemetry } from "./workspaceGuides";
import { workspaceModules } from "./workspaceModules";

export const { workspaceGuide, workspaceEffectApis } =
  workspaceModules(Workspace);

export const devToolsGuide = workspaceGuide(
  telemetry,
  "effect-devtools",
  "Effect DevTools Guide",
  "./server-devtools/telemetry.md",
);

export const reactDevToolsGuide = workspaceGuide(
  telemetry,
  "react-devtools",
  "React DevTools Tracing Guide",
  "./client-react-devtools/telemetry.md",
);

export const workerTracingGuide = workspaceGuide(
  telemetry,
  "worker-tracing",
  "Worker Tracing Guide",
  "./alchemy/cloudflare-worker/telemetry.md",
);

import type { GraphData } from "~/components/catalog-graph/data";

const toolkit = "module:package-ai-toolkit-webfetch";
const service = "module:package-ai-chat-service";
const model = "module:package-ai-core";
const contracts = "module:domain-chat-contracts";
const ai = "target:package-ai";

export const webFetchIds = new Set([toolkit, ai]);

// The visible part of the Labs and Official graph after Explorer bundles internal modules.
export const webFetchGraph: GraphData = {
  nodes: [
    {
      id: toolkit,
      title: "Web Fetch Toolkit",
      source: "Labs",
      kind: "module",
      templateLines: 0,
    },
    {
      id: service,
      title: "AI Chat Service",
      source: "Official",
      kind: "module",
      templateLines: 0,
    },
    {
      id: model,
      title: "AI Model Setup (Anthropic)",
      source: "Official",
      kind: "module",
      templateLines: 0,
    },
    {
      id: contracts,
      title: "AI Chat Contracts",
      source: "Official",
      kind: "module",
      templateLines: 0,
    },
    {
      id: ai,
      title: "AI Package",
      source: "Official",
      kind: "target",
      templateLines: 0,
    },
  ],
  links: [
    { source: toolkit, target: ai, kind: "supportedOn" },
    { source: toolkit, target: service, kind: "requiredModule" },
    { source: service, target: model, kind: "requiredModule" },
    { source: service, target: contracts, kind: "requiredModule" },
    { source: model, target: contracts, kind: "requiredModule" },
  ],
};

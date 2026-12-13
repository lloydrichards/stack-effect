import { identity } from "effect/Function";
import type { McpClientError } from "effect/ai";

export const mcpClientFailure = ({ reason }: McpClientError.McpClientError) =>
  reason._tag;

export const observeMcpClient = identity;

export const observeMcpPreparation = (
  _step: string,
  _classify: (error: never) => string,
) => identity;

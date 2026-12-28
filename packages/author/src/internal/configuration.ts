import {
  CatalogIssueSubject,
  defaultSupportedRuntimes,
  SupportedRuntime,
} from "@repo/domain/Catalog";
import { WorkspaceToolSetting } from "@repo/domain/StackConfig";
import { Array as Arr, Predicate, Result, Schema } from "effect";
import type { CatalogBuildIssue } from "../Build";
import type { ModuleOptions } from "../Define";
import type { EditList } from "../Template";

const toolSetting = WorkspaceToolSetting.pick(
  WorkspaceToolSetting.literals.filter((setting) => setting !== "typescript"),
);

const defaultFor = Schema.optionalKey(Schema.Array(SupportedRuntime));

/** @internal */
export const ToolChoice = Schema.Union([
  Schema.Struct({
    setting: Schema.Literal("typescript"),
    value: Schema.Literals(["6", "7"]),
    defaultFor,
  }),
  Schema.Struct({
    setting: toolSetting,
    value: Schema.NonEmptyString,
    defaultFor,
  }),
]);

const decodeChoice = Schema.decodeUnknownResult(ToolChoice);
const isToolSetting = Schema.is(WorkspaceToolSetting);

/** @internal */
export const configurationIssues = (
  id: string,
  source: string,
  options: ModuleOptions<EditList>,
): ReadonlyArray<CatalogBuildIssue> => {
  if (options.configures === undefined) return [];

  const issue = (reason: string): CatalogBuildIssue => ({
    subject: CatalogIssueSubject.cases.module.make({ id }),
    sources: [source],
    code: "invalid-options",
    message: `Module ${id} ${reason}`,
  });

  const result = decodeChoice(options.configures);

  if (Result.isFailure(result))
    return [issue(`has invalid configures: ${result.failure.message}`)];
  const { setting, defaultFor = [] } = result.success;
  const issues: Array<CatalogBuildIssue> = [];

  if (
    !options.on.some(
      (s) => (Predicate.isString(s) ? s : s.kind) === "workspace",
    )
  )
    issues.push(issue(`must support workspace to configure ${setting}`));

  for (const category of options.categories ?? []) {
    if (category !== setting && isToolSetting(category))
      issues.push(
        issue(
          `configures ${setting} and also declares tool category ${category}`,
        ),
      );
  }

  for (const runtime of Arr.difference(
    defaultFor,
    options.supportedRuntimes ?? defaultSupportedRuntimes,
  ))
    issues.push({
      ...issue(
        `claims the ${setting} default for unsupported runtime ${runtime}`,
      ),
      runtime,
    });

  return issues;
};

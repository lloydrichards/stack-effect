import type {
  CompositionOperation,
  MarkdownIndexOperation,
  PlanConflict,
  PlanOutcome,
} from "@repo/domain/Plan";
import { Array, Match, pipe } from "effect";
import { contributorNames } from "../components/ScaffoldTree";

/**
 * A file outcome fully resolved for LLM consumption.
 *
 * - `create`: the file does not exist; write `contents` verbatim.
 * - `modify`: the file exists; apply `instructions` to the current contents.
 *
 * For brownfield repos, `instructions` describe atomic edits the LLM should
 * make to an existing file rather than overwriting it entirely.
 */
type LlmFileOutcome = {
  path: string;
  classification: string;
  contents: string | undefined;
  instructions: ReadonlyArray<string>;
};

type LlmPlanSummary = {
  total: number;
  create: number;
  modify: number;
  unchanged: number;
  conflict: number;
};

type LlmPlanOutput = {
  summary: LlmPlanSummary;
  tree: string;
  files: ReadonlyArray<LlmFileOutcome>;
  conflicts: ReadonlyArray<{
    path: string;
    kind: string;
    description: string;
    /** The targets and modules whose contributions raised the conflict, such as `server/api:server-http-api`. */
    contributors: ReadonlyArray<string>;
  }>;
  finalize: ReadonlyArray<{
    label: string;
    command: string;
  }>;
};

const markdownBlock = (id: string, contents: string) =>
  [
    `<!-- stack-effect:section ${id} -->`,
    contents.replace(/(?:\r?\n)+$/u, ""),
    `<!-- stack-effect:end ${id} -->`,
  ].join("\n\n");

const renderMarkdownIndex = (path: string, index: MarkdownIndexOperation) => {
  const installed = index.guides.filter((guide) => guide.installed);
  const absent = index.guides.filter((guide) => !guide.installed);

  const linkBlock = (guide: MarkdownIndexOperation["guides"][number]) =>
    markdownBlock(
      guide.sectionId,
      `- [${guide.label}](${guide.path}) — ${guide.description}`,
    );

  return [
    `In \`${path}\`, preserve existing text and line endings. Recognize markers only in standalone, top-level HTML comments. If markers are malformed, report a conflict and stop.`,
    ...(index.previousParagraphs.length > 0
      ? [
          "If the index lacks `<!-- stack-effect:guide -->`, look for any one of the following exact top-level Markdown paragraphs.",
          ...index.previousParagraphs,
          "If one matches, append the following text once, after a blank line. If none match, report a conflict and stop.",
          index.guideSection.trimEnd(),
        ]
      : [
          "If the index has no standalone `<!-- stack-effect:guide -->` marker, leave the file unchanged and report a conflict.",
        ]),
    ...(installed.length > 0
      ? [
          "Installed guides",
          "Keep each existing marked section, including edits. Insert missing blocks in section ID order after the guide marker and before any trailing notes. Separate blocks with a blank line.",
          ...installed.map(linkBlock),
        ]
      : []),
    ...(absent.length > 0
      ? [
          "Uninstalled guides",
          "Skip missing sections. Remove a marked section only if it matches the block exactly. If it was edited, report a conflict and stop.",
          ...absent.map(linkBlock),
        ]
      : []),
  ].join("\n\n");
};

const renderOperation = (path: string, op: CompositionOperation): string =>
  Match.value(op).pipe(
    Match.tag(
      "env-example",
      (entry) =>
        `In \`${path}\`, append these lines only if ${entry.name} has no active or commented assignment. Preserve all existing text and line endings:\n# ${entry.comment}\n${entry.commented ? "# " : ""}${entry.name}=${entry.value}`,
    ),
    Match.tag("markdown-index", (o) => renderMarkdownIndex(path, o)),
    Match.tag("markdown-section", (o) =>
      [
        `In \`${path}\`, keep the existing section "${o.sectionId}" if present. Otherwise insert the following block in section ID order, preserving all other text:`,
        markdownBlock(o.sectionId, o.contents),
      ].join("\n"),
    ),
    Match.tag("json-pkg-exports", (o) => {
      const entries = o.entries
        .map((e) => `  "${e.name}": "${e.value}"`)
        .join("\n");

      return `In \`${path}\`, add these entries to the "exports" field:\n${entries}`;
    }),
    Match.tag("json-pkg-deps", (o) => {
      const entries = o.entries
        .map((e) => `  "${e.name}": "${e.value}"`)
        .join("\n");

      return `In \`${path}\`, add these packages to "${o.section}":\n${entries}`;
    }),
    Match.tag(
      "json-workspace-members",
      (o) => `${o.field}: ${o.members.join(", ")}`,
    ),
    Match.tag(
      "json-effect-unstable-apis",
      (o) =>
        `In \`${path}\`, merge these modules into the Effect plugin's allowedUnstableApis: ${o.modules.join(", ")}`,
    ),
    Match.tag("json-pkg-scripts", (o) => {
      const entries = o.entries
        .map((e) => `  "${e.name}": "${e.value}"`)
        .join("\n");

      return `In \`${path}\`, add these scripts:\n${entries}`;
    }),
    Match.tag("ts-add-import", (o) => {
      const specifiers = o.namedImports
        ? `{ ${o.namedImports.join(", ")} }`
        : (o.defaultImport ?? "*");

      const typePrefix = o.typeOnly ? "type " : "";

      return `In \`${path}\`, add import: \`import ${typePrefix}${specifiers} from "${o.moduleSpecifier}"\``;
    }),
    Match.tag("ts-append-call-arg", (o) => {
      return `In \`${path}\`, find \`const ${o.targetVariable} = ${o.functionName}(...)\` and append \`${o.argument}\` as an additional argument`;
    }),
    Match.tag("ts-object-field", (o) => {
      return `In \`${path}\`, find \`const ${o.targetVariable} = ${o.functionName}({...})\` and add field \`${o.field}\``;
    }),
    Match.tag("ts-jsx-slot", (o) => {
      return `In \`${path}\`, inject content at slot \`@slot:${o.slotId}\``;
    }),
    Match.exhaustive,
  );

const describeConflict = (
  conflict: PlanConflict,
): { path: string; kind: string; description: string } =>
  Match.value(conflict).pipe(
    Match.tag("exports", (c) => ({
      path: c.path,
      kind: "exports",
      description: `Export entry "${c.name}" already exists in ${c.path}`,
    })),
    Match.tag("dependencies", (c) => ({
      path: c.path,
      kind: "dependencies",
      description: `Package "${c.name}" already exists in ${c.section} of ${c.path}`,
    })),
    Match.tag("scripts", (c) => ({
      path: c.path,
      kind: "scripts",
      description: `Script "${c.name}" already exists in ${c.path}`,
    })),
    Match.tag("tsconfig", (c) => ({
      path: c.path,
      kind: "tsconfig",
      description: `TypeScript config at ${c.path} already exists and may need manual merging`,
    })),
    Match.tag("completeFile", (c) => ({
      path: c.path,
      kind: "file-exists",
      description: `File ${c.path} already exists; review and merge manually`,
    })),
    Match.tag("compositionTargetNotFound", (c) => ({
      path: c.path,
      kind: "target-not-found",
      description: `Cannot find \`const ${c.targetVariable} = ${c.functionName}(...)\` in ${c.path}; add the argument manually`,
    })),
    Match.tag("requiredCallMismatch", (c) => ({
      path: c.path,
      kind: "required-call-mismatch",
      description: `Review ${c.targetVariable} in ${c.path} before composing the entry point. Its ${c.functionName} call or imports differ from the supported forms.`,
    })),
    Match.tag("jsxSlotTargetNotFound", (c) => ({
      path: c.path,
      kind: "jsx-slot-target-not-found",
      description: `Cannot find JSX slot \`@slot:${c.slotId}\` in ${c.path}; add the content manually`,
    })),
    Match.exhaustive,
  );

const renderConflict = (conflict: PlanConflict) => ({
  ...describeConflict(conflict),
  contributors: contributorNames([conflict]),
});

/**
 * Render a Plan into LLM-consumable output.
 *
 * For `complete` outcomes: pass through contents directly.
 * For `composed` outcomes: render operations as edit instructions.
 *
 * When classification is "create", the LLM should write the seed and apply
 * instructions. For "modify", complete outcomes replace the current file with
 * `contents`, while composed outcomes apply their instructions to the current
 * file. Conflicts always require an explicit resolution.
 */
export const render = (plan: {
  outcomes: ReadonlyArray<PlanOutcome>;
  conflicts: ReadonlyArray<PlanConflict>;
  finalize?: ReadonlyArray<{ label: string; command: string }>;
  summary: LlmPlanSummary;
  tree: string;
}): LlmPlanOutput => {
  const files: Array<LlmFileOutcome> = pipe(
    plan.outcomes,
    Array.map((outcome) =>
      Match.value(outcome).pipe(
        Match.tag("complete", (o) => ({
          path: o.path,
          classification: o.classification,
          contents: o.contents,
          instructions: Array.empty<string>(),
        })),
        Match.tag("composed", (o) => ({
          path: o.path,
          classification: o.classification,
          contents: o.seedContents,
          instructions: o.operations.map((op) => renderOperation(o.path, op)),
        })),
        Match.exhaustive,
      ),
    ),
  );

  const conflicts = pipe(plan.conflicts, Array.map(renderConflict));

  return {
    summary: plan.summary,
    tree: plan.tree,
    files,
    conflicts,
    finalize: plan.finalize ?? [],
  };
};

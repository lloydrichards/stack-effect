import type {
  CliReference,
  CliReferenceArgument,
  CliReferenceCommand,
  CliReferenceFlag,
} from "./CliReference";

type CliReferencePage = {
  slug: string;
  content: string;
};

const generatedNotice =
  "{/* Generated from the Stack Effect CLI command tree. Do not edit directly. */}";

const escapeTableCell = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("|", "\\|")
    .replaceAll("\n", " ");

const escapeCodeCell = (value: string): string =>
  value.replaceAll("|", "\\|").replaceAll("\n", " ");

const inlineCode = (value: string): string => `\`${value}\``;

const codeBlock = (value: string): string => ["```sh", value, "```"].join("\n");

const section = (...parts: ReadonlyArray<string>): string =>
  parts.filter((part) => part.length > 0).join("\n\n");

const markdownTable = (
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
): string =>
  [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");

const flagUsage = (flag: CliReferenceFlag): string => {
  const names = [`--${flag.name}`, ...flag.aliases].join(", ");

  return flag.type === "boolean" ? names : `${names} ${flag.type}`;
};

const renderFlags = (
  title: string,
  flags: ReadonlyArray<CliReferenceFlag>,
  headingLevel: number,
): string => {
  if (flags.length === 0) return "";

  return section(
    `${"#".repeat(headingLevel)} ${title}`,
    markdownTable(
      ["Option", "Description"],
      flags.map((flag) => {
        const description = flag.description ?? "";
        const required = flag.required ? " Required." : "";

        return [
          inlineCode(escapeCodeCell(flagUsage(flag))),
          escapeTableCell(`${description}${required}`),
        ];
      }),
    ),
  );
};

const renderArguments = (
  arguments_: ReadonlyArray<CliReferenceArgument>,
  headingLevel: number,
): string => {
  if (arguments_.length === 0) return "";

  return section(
    `${"#".repeat(headingLevel)} Arguments`,
    markdownTable(
      ["Argument", "Type", "Description"],
      arguments_.map((argument) => {
        const name = `${argument.name}${argument.variadic ? "..." : ""}`;

        const description =
          argument.description ??
          (argument.required ? "Required." : "Optional.");

        return [
          inlineCode(escapeCodeCell(name)),
          inlineCode(escapeCodeCell(argument.type)),
          escapeTableCell(description),
        ];
      }),
    ),
  );
};

const renderExamples = (
  examples: CliReferenceCommand["examples"],
  headingLevel: number,
): string => {
  if (examples.length === 0) return "";

  return section(
    `${"#".repeat(headingLevel)} Examples`,
    ...examples.map((example) => {
      // Only the single-target dry run has a direct Builder equivalent here.
      const preview =
        /^stack-effect create ([\w-]+) --dry-run --target ([\w/,:-]+)$/.exec(
          example.command,
        );

      return section(
        example.description ?? "",
        preview
          ? `<BuilderCommand name="${preview[1]}" targets={["${preview[2]}"]} flags={{ dryRun: true }} />`
          : codeBlock(example.command),
      );
    }),
  );
};

const renderSubcommands = (
  command: CliReferenceCommand,
  headingLevel: number,
): string => {
  if (command.subcommands.length === 0) return "";

  return section(
    `${"#".repeat(headingLevel)} Subcommands`,
    markdownTable(
      ["Command", "Description"],
      command.subcommands.map((subcommand) => {
        const description =
          subcommand.shortDescription ?? subcommand.description;

        const href = `#${[...command.path, subcommand.name].join("-")}`;

        return [
          `[${inlineCode(subcommand.name)}](${href})`,
          escapeTableCell(description),
        ];
      }),
    ),
  );
};

const renderCommandSections = (
  command: CliReferenceCommand,
  headingLevel: number,
): string =>
  section(
    `${"#".repeat(headingLevel)} ${command.path.join(" ")}`,
    command.description,
    `${"#".repeat(headingLevel + 1)} Usage`,
    codeBlock(command.usage),
    renderSubcommands(command, headingLevel + 1),
    renderArguments(command.arguments, headingLevel + 1),
    renderFlags("Options", command.flags, headingLevel + 1),
    renderExamples(command.examples, headingLevel + 1),
  );

const renderGuides = (command: CliReferenceCommand): string => {
  const commandName = command.path[1];

  if (command.path.length !== 2 || commandName === undefined) return "";

  switch (commandName) {
    case "create":
    case "add":
      return section(
        "## Guides",
        "See [how to bind a named database](/organize-targets#use-a-named-database-for-todo-list) for a complete `--bind-target` example.",
      );
    case "init":
      return section(
        "## Guides",
        "Follow [Getting started](/getting-started) to scaffold your first project, or read [How Stack Effect changes your repository](/how-it-works) to understand previews, conflicts, approvals, and writes.",
      );
    case "graph":
      return section(
        "## Read an edge",
        "For example, `workspace-agents-md → workspace` means the workspace supports that module.",
        "In Explorer, follow **Agent Instructions** to **Project Initialization** to see the same relationship.",
        '<ExplorerSelection targets={["workspace/root:workspace-agents-md"]} />',
      );
    case "plan":
      return section(
        "## Read the tree",
        "For a new server, look for `apps/api/src/index.ts`. This excerpt shows the plus sign that marks a new file.",
        "```text\napps\n╰── api\n    ╰── src\n        ╰── [+] index.ts\n```",
        "Open the server in Builder to inspect the files for a new project. Run `plan` locally to compare them with your repository.",
        '<BuilderCommand name="my-app" targets={["server/api:server-http-api"]} flags={{ dryRun: true }} />',
        "See [Use Stack Effect with coding agents](/use-with-coding-agents) for a complete planning session.",
      );
    case "schema":
      return section(
        "## Guide",
        "[Use Stack Effect with coding agents](/use-with-coding-agents) for the complete non-interactive discovery, planning, approval, and verification workflow.",
      );
    default:
      return "";
  }
};

const renderCommandPage = (
  reference: CliReference,
  command: CliReferenceCommand,
): CliReferencePage => {
  const descendants = reference.commands.filter(
    (candidate) =>
      candidate.path.length > command.path.length &&
      command.path.every((part, index) => candidate.path[index] === part),
  );

  return {
    slug: command.path.slice(1).join("-"),
    content: `${section(
      generatedNotice,
      renderCommandSections(command, 1),
      renderGuides(command),
      ...descendants.map((descendant) => renderCommandSections(descendant, 2)),
    )}\n`,
  };
};

const renderIndexPage = (
  reference: CliReference,
  commands: ReadonlyArray<CliReferenceCommand>,
): CliReferencePage => {
  const root = reference.commands.find((command) => command.path.length === 1);

  return {
    slug: "index",
    content: `${section(
      generatedNotice,
      "# CLI reference",
      `Commands, arguments, options, and examples for ${inlineCode(`${reference.name} v${reference.version}`)}. These pages are generated from the current Effect CLI command tree.`,
      "Catalog-dependent commands load current definitions from the official registry. If the registry is temporarily unavailable, a validated user cache may be used with a warning on stderr. See [Catalog updates and offline use](/catalog-registry).",
      "## Commands",
      markdownTable(
        ["Command", "Description"],
        commands.map((command) => [
          `[${inlineCode(command.path.join(" "))}](/reference/cli/${command.path.slice(1).join("-")})`,
          escapeTableCell(command.description),
        ]),
      ),
      "## Usage",
      codeBlock(root?.usage ?? `${reference.name} <subcommand> [flags]`),
      renderFlags("Global options", root?.globalFlags ?? [], 2),
    )}\n`,
  };
};

export const renderCliReferencePages = (
  reference: CliReference,
): ReadonlyArray<CliReferencePage> => {
  const commands = reference.commands.filter(
    (command) => command.path.length === 2,
  );

  return [
    renderIndexPage(reference, commands),
    ...commands.map((command) => renderCommandPage(reference, command)),
  ];
};

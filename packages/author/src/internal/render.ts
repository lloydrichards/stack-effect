import type { CatalogIssueSubject } from "@repo/domain/Catalog";
import {
  Effect,
  FileSystem,
  Inspectable,
  Path,
  PlatformError,
  Predicate,
  Result,
} from "effect";
import {
  BuildRoot,
  type CatalogBuildIssue,
  type TemplateProvenance,
} from "../Build";
import type { ContributionInput, ManyDependency } from "../Define";
import type {
  Contents,
  Edit,
  FileContext,
  RuntimeFileBody,
  RuntimeName,
  RuntimeVariantErrors,
  Text,
} from "../Template";
import { applyConditions, eligibleRuntimes, type Clause } from "./conditions";
import { brand, type editTypes } from "./contract";
import { bindReferences, requirement } from "./dependencies";
import { decodeUtf8, makeLocations } from "./locations";

const edit = Symbol.for("@stack-effect/author/edit");
const variants = Symbol.for("@stack-effect/author/variants");

type Variant = { readonly runtime: RuntimeName; readonly contents: string };

/** @internal */
export type RuntimeBodies = { readonly [variants]: ReadonlyArray<Variant> };

/** @internal */
export type ManifestField = Extract<
  ContributionInput,
  { _tag: "pkg-json-entry" }
>["field"];

type EditDescription<E, R> =
  | ContributionInput
  | {
      readonly destination: string;
      readonly field: ManifestField;
      readonly name: Text;
      readonly value: Text;
    }
  | { readonly destination: string; readonly contents: Contents<E, R> }
  | {
      readonly destination: string;
      readonly source: string;
      readonly createOnly?: boolean;
    };

/** @internal */
export class EditDescriptor<E, R> {
  readonly [brand] = "generated-edit" as const;
  declare readonly [editTypes]: readonly [E, R];
  readonly [edit]: EditDescription<E, R>;
  readonly groups: ReadonlyArray<Clause | ManyDependency>;
  constructor(
    description: EditDescription<E, R>,
    groups: ReadonlyArray<Clause | ManyDependency> = [],
  ) {
    this.groups = groups;
    this[edit] = description;
  }
}

/** Check inline edit diagnostics without running generators or reading copies. @internal */
export const isInlineEdit = <E, R>(input: Edit<E, R>) => {
  const description = edit in input ? input[edit] : input;

  return (
    !("source" in description) &&
    !(
      "contents" in description &&
      (Effect.isEffect(description.contents) ||
        Predicate.isFunction(description.contents))
    )
  );
};

/** @internal */
export const groupEdits = <E, R>(
  group: Clause | ManyDependency,
  edits: ReadonlyArray<Edit<E, R>>,
) =>
  edits.map((input) =>
    edit in input
      ? new EditDescriptor(input[edit], [...input.groups, group])
      : new EditDescriptor<E, R>(input, [group]),
  );

/** @internal */
export const readSource = Effect.fnUntraced(function* (source: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* BuildRoot;

  const invalid = (description: string) =>
    PlatformError.badArgument({
      module: "Catalog",
      method: "readText",
      description,
    });

  const locations = yield* makeLocations(root).pipe(
    Effect.mapError((issues) =>
      invalid(issues.map((i) => i.message).join(", ")),
    ),
  );

  const { file, display } = yield* locations
    .withinRoot(path.resolve(root, source))
    .pipe(Effect.mapError((reason) => invalid(source + " " + reason)));

  const bytes = yield* fs.readFile(file);

  const text = yield* decodeUtf8(bytes).pipe(
    Effect.mapError((reason) => invalid(source + " " + reason)),
  );

  return { text, template: display };
});

const fileContext = (
  root: string,
  supported: ReadonlyArray<RuntimeName>,
): FileContext => {
  const runtimes = (["bun", "node", "deno"] as const).filter((r) =>
    supported.includes(r),
  );

  const renderVariants = Effect.fnUntraced(function* <E, R>(
    render: (runtime: RuntimeName) => string | Effect.Effect<string, E, R>,
  ) {
    const [bodies, failures] = yield* Effect.partition(runtimes, (runtime) => {
      const value = render(runtime);

      return (Predicate.isString(value) ? Effect.succeed(value) : value).pipe(
        Effect.map((contents) => ({ runtime, contents })),
        Effect.mapError((cause) => ({ runtime, cause })),
      );
    });

    if (failures.length)
      return yield* Effect.fail({
        _tag: "RuntimeVariantErrors",
        failures,
      } satisfies RuntimeVariantErrors<E>);

    return {
      [brand]: "runtime-file-body",
      [variants]: bodies,
    } satisfies RuntimeFileBody;
  });

  function byRuntime(
    render: (runtime: RuntimeName) => string,
  ): Effect.Effect<RuntimeFileBody>;
  function byRuntime<E, R>(
    render: (runtime: RuntimeName) => Effect.Effect<string, E, R>,
  ): Effect.Effect<
    RuntimeFileBody,
    [E] extends [never] ? never : RuntimeVariantErrors<E>,
    R
  >;
  function byRuntime<E, R>(
    render: (runtime: RuntimeName) => string | Effect.Effect<string, E, R>,
  ): Effect.Effect<RuntimeFileBody, RuntimeVariantErrors<E>, R> {
    return renderVariants(render);
  }

  return { root, config: { byRuntime } };
};

type PublishedEdit = {
  contribution: ContributionInput;
  template?: string;
  runtime?: RuntimeName;
};

const materialize = Effect.fnUntraced(function* <E, R>(
  description: EditDescription<E, R>,
  ctx: FileContext,
  subject: CatalogIssueSubject,
  source: string,
): Effect.fn.Return<
  ReadonlyArray<PublishedEdit>,
  ReadonlyArray<CatalogBuildIssue>,
  R | BuildRoot | FileSystem.FileSystem | Path.Path
> {
  if ("_tag" in description) return [{ contribution: description }];
  const path = description.destination;

  if ("field" in description) {
    return [
      {
        contribution: {
          _tag: "pkg-json-entry",
          path,
          field: description.field,
          name: String(description.name),
          value: String(description.value),
        },
      },
    ];
  }

  const issue = (cause: unknown): CatalogBuildIssue => ({
    subject,
    sources: [source],
    destination: path,
    code: "file-generation-failed",
    cause,
    message:
      cause instanceof Error
        ? cause.message
        : Inspectable.toStringUnknown(cause),
  });

  if ("source" in description) {
    const copy = yield* readSource(description.source).pipe(
      Effect.mapError((error) => [
        {
          ...issue(error),
          template: description.source,
          code: Predicate.isTagged(error.reason, "NotFound")
            ? ("missing-template" as const)
            : ("invalid-template" as const),
        },
      ]),
    );

    const contribution = {
      _tag: "file",
      path,
      contents: copy.text,
    } as const;

    return [
      {
        contribution: description.createOnly
          ? { ...contribution, createOnly: true }
          : contribution,
        template: copy.template,
      },
    ];
  }

  const contents = description.contents;
  const value = Predicate.isFunction(contents) ? contents(ctx) : contents;

  const body = Effect.isEffect(value)
    ? yield* value.pipe(
        Effect.mapError((cause) =>
          isVariantFailure(cause)
            ? cause.failures.map((f) => ({
                ...issue(f.cause),
                runtime: f.runtime,
              }))
            : [issue(cause)],
        ),
      )
    : value;

  if (!Predicate.isString(body) && variants in body) {
    return body[variants].map(({ runtime, contents }) => ({
      runtime,
      contribution: { _tag: "file", path, contents },
    }));
  }

  return [{ contribution: { _tag: "file", path, contents: String(body) } }];
});

/** @internal */
export const renderEdits = Effect.fnUntraced(function* <E, R>(
  edits: ReadonlyArray<Edit<E, R>>,
  owner: {
    subject: CatalogIssueSubject;
    source: string;
    roles: ReadonlyMap<string, string>;
  },
  runtimes: ReadonlyArray<RuntimeName> = ["bun", "node"],
) {
  const { subject, source, roles } = owner;
  const root = yield* BuildRoot;

  const groups = yield* Effect.forEach(
    edits,
    Effect.fnUntraced(function* (input) {
      const description = edit in input ? input[edit] : input;
      const groups = edit in input ? input.groups : [];
      const guards = groups.filter((g) => "field" in g);
      const loops = groups.filter((g) => requirement in g);
      const loop = loops.at(-1);

      const path =
        "destination" in description
          ? description.destination
          : description.path;

      const destination = Predicate.isString(path) ? path : path.url;

      const locateIssue = (
        issue: string | Pick<CatalogBuildIssue, "code" | "message">,
      ): ReadonlyArray<CatalogBuildIssue> => [
        {
          subject,
          sources: [source],
          destination,
          ...(Predicate.isString(issue)
            ? { code: "unsupported-capability" as const, message: issue }
            : issue),
        },
      ];

      if (loop !== undefined) {
        const { role, reference } = loop[requirement];

        const other =
          loops.at(-2)?.[requirement].role ??
          ("forEach" in description ? description.forEach : undefined);

        if (other !== undefined)
          return yield* Effect.fail(
            locateIssue(
              `Cannot repeat over "${Predicate.isString(other) ? other : other.url}" inside "${role}"`,
            ),
          );

        if (!roles.has(reference))
          return yield* Effect.fail(
            locateIssue({
              code: "missing-reference",
              message: `Uses undeclared dependency role "${role}"`,
            }),
          );
      }

      const supported = eligibleRuntimes(runtimes, guards);

      if (
        supported.length === 0 &&
        guards.some((guard) => guard.field === "runtime")
      )
        return [];

      const items = yield* materialize(
        description,
        fileContext(root, supported),
        subject,
        source,
      );

      return yield* Effect.forEach(items, (item) =>
        bindReferences(
          loop
            ? { ...item.contribution, forEach: loop[requirement].role }
            : item.contribution,
          subject,
          roles,
          loop,
        ).pipe(
          Effect.flatMap((contribution) =>
            applyConditions(contribution, guards, item.runtime),
          ),
          Effect.map((contribution) => ({ ...item, contribution })),
          Effect.mapError(locateIssue),
        ),
      );
    }, Effect.result),
  );

  const published = groups.flatMap((group) =>
    Result.isSuccess(group) ? group.success : [],
  );

  let contribution = 0;

  const failures = groups.flatMap((group) => {
    if (Result.isFailure(group))
      return group.failure.map((issue) => ({ contribution, issue }));

    contribution += group.success.length;

    return [];
  });

  const templates: Array<TemplateProvenance> = published.flatMap(
    ({ contribution, template }, i) =>
      template === undefined || !Predicate.isString(contribution.path)
        ? []
        : [
            {
              contribution: i,
              field: "contents",
              contributionPath: contribution.path,
              template,
            },
          ],
  );

  return {
    contributions: published.map((p) => p.contribution),
    templates,
    failures,
  };
});

const isVariantFailure = (
  cause: unknown,
): cause is RuntimeVariantErrors<unknown> =>
  Predicate.isTagged(cause, "RuntimeVariantErrors") &&
  Predicate.hasProperty(cause, "failures") &&
  Array.isArray(cause.failures) &&
  cause.failures.every(
    (f) =>
      Predicate.hasProperty(f, "runtime") && Predicate.hasProperty(f, "cause"),
  );

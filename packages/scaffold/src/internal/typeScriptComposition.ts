import { ApplyError } from "@repo/domain/Apply";
import { RequiredCall } from "@repo/domain/Catalog";
import type {
  TsAddImportOp,
  TsAppendCallArgOp,
  TsJsxSlotOp,
  TsObjectFieldOp,
  TypeScriptCompositionOperation,
} from "@repo/domain/Plan";
import { Effect, Equal, Match, Option, pipe, Predicate, Schema } from "effect";
import type { CallExpression, Node, SourceFile } from "ts-morph";
import {
  IndentationText,
  NewLineKind,
  Project,
  QuoteKind,
  SyntaxKind,
  VariableDeclarationKind,
  ts,
} from "ts-morph";
import { findJsxSlotMarker, isJsxSlotMarker, jsxSlotMarker } from "./jsxSlot";

const applyTsAddImport = (sourceFile: SourceFile, op: TsAddImportOp) => {
  // Older projects may already bind a name through another specifier, such as
  // a package barrel instead of its subpath export. A second binding of the
  // same name would not parse, so keep the existing import.
  const bound = localImportBindings(sourceFile);

  const unbound = (name: string | undefined) =>
    name === undefined || bound.has(name) ? undefined : name;

  const namedImports = op.namedImports?.filter((name) => !bound.has(name));
  const defaultImport = unbound(op.defaultImport);
  const namespaceImport = unbound(op.namespaceImport);

  const requested = [
    ...(op.namedImports ?? []),
    op.defaultImport,
    op.namespaceImport,
  ].filter(Predicate.isNotUndefined);

  const added = [
    ...(namedImports ?? []),
    defaultImport,
    namespaceImport,
  ].filter(Predicate.isNotUndefined);

  if (requested.length > 0 && added.length === 0) {
    return;
  }

  // A namespace import cannot share its declaration with other bindings, so a
  // module imported as a namespace gets a second declaration for the rest.
  const existingImport = sourceFile.getImportDeclaration(
    (decl) =>
      decl.getModuleSpecifierValue() === op.moduleSpecifier &&
      decl.getNamespaceImport() === undefined,
  );

  if (existingImport === undefined) {
    sourceFile.addImportDeclaration({
      moduleSpecifier: op.moduleSpecifier,
      isTypeOnly: op.typeOnly ?? false,
      ...(namedImports?.length && { namedImports }),
      ...(defaultImport && { defaultImport }),
      ...(namespaceImport && { namespaceImport }),
    });

    return;
  }

  existingImport.addNamedImports(namedImports ?? []);
};

const localImportBindings = (sourceFile: SourceFile): ReadonlySet<string> =>
  new Set(
    sourceFile
      .getImportDeclarations()
      .flatMap((decl) => [
        ...decl
          .getNamedImports()
          .map((named) => named.getAliasNode()?.getText() ?? named.getName()),
        ...[decl.getDefaultImport(), decl.getNamespaceImport()].flatMap(
          (identifier) =>
            identifier === undefined ? [] : [identifier.getText()],
        ),
      ]),
  );

// A sole array-literal argument, as in `Command.withSubcommands([])`, takes
// the new value as an element instead of a second argument.
const appendToCallOrArray = (call: CallExpression, argument: string): void => {
  const args = call.getArguments();

  if (args.length === 1 && args[0]?.isKind(SyntaxKind.ArrayLiteralExpression)) {
    const array = args[0].asKindOrThrow(SyntaxKind.ArrayLiteralExpression);

    const alreadyExists = array
      .getElements()
      .some((el) => el.getText() === argument);

    if (!alreadyExists) {
      array.addElement(argument);
    }

    return;
  }

  const alreadyExists = args.some((arg) => arg.getText() === argument);

  if (!alreadyExists) {
    call.addArgument(argument);
  }
};

const getTargetInitializer = (sourceFile: SourceFile, targetVariable: string) =>
  pipe(
    Option.fromNullishOr(sourceFile.getVariableDeclaration(targetVariable)),
    Option.flatMap((declaration) =>
      Option.fromNullishOr(declaration.getInitializer()),
    ),
  );

const isMatchingFunctionCall = (
  call: CallExpression,
  functionName: string,
): boolean => {
  const expression = call.getExpression();

  if (expression.isKind(SyntaxKind.PropertyAccessExpression)) {
    return expression.getText() === functionName;
  }

  if (expression.isKind(SyntaxKind.Identifier)) {
    const name = expression.getText();

    return name === functionName || functionName.endsWith(`.${name}`);
  }

  return false;
};

const findCallExpression = (
  initializer: Node,
  functionName: string,
): CallExpression | undefined => {
  if (
    initializer.isKind(SyntaxKind.CallExpression) &&
    isMatchingFunctionCall(initializer, functionName)
  ) {
    return initializer;
  }

  return initializer
    .getDescendantsOfKind(SyntaxKind.CallExpression)
    .find((call) => isMatchingFunctionCall(call, functionName));
};

const toOuterCurriedCall = (call: CallExpression): CallExpression => {
  const parent = call.getParent();

  if (
    parent?.isKind(SyntaxKind.CallExpression) &&
    parent.getExpression() === call
  ) {
    // NOTE: Curried calls carry the composition argument on the outer call.
    return parent;
  }

  return call;
};

/** The call a `ts-call-arg` or `ts-object-field` contribution composes into. */
type CompositionTarget = {
  readonly targetVariable: string;
  readonly functionName: string;
  readonly requiredCall?: RequiredCall | undefined;
  readonly afterArgument?: string | undefined;
  readonly allowFollowingArguments?: true | undefined;
  readonly argument?: string | undefined;
};

const describeCompositionTarget = ({
  targetVariable,
  functionName,
}: CompositionTarget) => `const ${targetVariable} = ${functionName}(...)`;

// An anchored edit targets the outer initializer only. Descendant calls belong
// to the application's implementation and may coincidentally use the same method.
const anchoredCall = (
  initializer: Node,
  op: CompositionTarget,
  afterArgument: string,
) => {
  const call = initializer.asKind(SyntaxKind.CallExpression);

  if (call === undefined) return undefined;
  const callee = call.getExpression();

  const functionName =
    callee.asKind(SyntaxKind.PropertyAccessExpression)?.getName() ??
    callee.getText();

  if (functionName !== op.functionName && callee.getText() !== op.functionName)
    return undefined;

  const args = call
    .getArguments()
    .map((arg) => expressionStructure(arg.getText()));

  const positions = (expression: string) => {
    const expected = expressionStructure(expression);

    return args.flatMap((arg, index) =>
      Equal.equals(arg, expected) ? [index] : [],
    );
  };

  const anchors = positions(afterArgument);
  const anchor = anchors[0];

  if (anchor === undefined || anchors.length !== 1 || op.argument === undefined)
    return undefined;

  const index = anchor + 1;
  const existing = positions(op.argument);

  if (existing.some((position) => position !== index)) return undefined;
  const present = existing.length > 0;

  if (!op.allowFollowingArguments && args.length !== index + Number(present))
    return undefined;

  return { call, insertion: { index, present } };
};

type TargetCall = {
  readonly call: CallExpression;
  readonly insertion?: { readonly index: number; readonly present: boolean };
};

const findTargetCall = (sourceFile: SourceFile, op: CompositionTarget) =>
  pipe(
    getTargetInitializer(sourceFile, op.targetVariable),
    Option.flatMap((initializer): Option.Option<TargetCall> => {
      if (op.afterArgument !== undefined)
        return Option.fromUndefinedOr(
          anchoredCall(initializer, op, op.afterArgument),
        );

      return Option.fromUndefinedOr(
        findCallExpression(initializer, op.functionName),
      ).pipe(Option.map((call) => ({ call })));
    }),
  );

/** @internal */
export class RequiredCallMismatch extends Schema.TaggedError<
  RequiredCallMismatch,
  { readonly brand: unique symbol }
>()("RequiredCallMismatch", {
  targetVariable: Schema.String,
  guard: RequiredCall,
}) {}

const applyTsAppendCallArg = Effect.fnUntraced(function* (
  sourceFile: SourceFile,
  op: TsAppendCallArgOp,
) {
  if (op.requiredCall && !matchesRequiredCall(sourceFile, op.requiredCall))
    return yield* new ApplyError({
      cause: new RequiredCallMismatch({
        targetVariable: op.targetVariable,
        guard: op.requiredCall,
      }),
      message: `Review the customized ${describeCompositionTarget(op.requiredCall)} before composing ${op.targetVariable}.`,
    });

  const call = findTargetCall(sourceFile, op);

  if (Option.isNone(call))
    return yield* new ApplyError({
      message: `Could not find \`${describeCompositionTarget(op)}\` during TypeScript composition.`,
    });

  const { call: matched, insertion } = call.value;

  if (insertion !== undefined) {
    if (!insertion.present)
      matched.insertArgument(insertion.index, op.argument);

    return;
  }

  const target = toOuterCurriedCall(matched);
  appendToCallOrArray(target, op.argument);

  if (target.getExpression().getText() !== "Layer.mergeAll") return;

  const layerImport = sourceFile.getImportDeclaration("effect");

  const importsLayer = layerImport
    ?.getNamedImports()
    .some(
      (named) =>
        named.getName() === "Layer" && named.getAliasNode() === undefined,
    );

  if (!importsLayer) return;

  const args = target.getArguments();
  const placeholder = args.find((arg) => arg.getText() === "Layer.empty");

  const hasLayer = args.some(
    (arg) =>
      arg.getText() !== "Layer.empty" && !arg.isKind(SyntaxKind.SpreadElement),
  );

  // A plain array spread cannot supply mergeAll's required first argument.
  const exposesLeadingSpread =
    placeholder === args[0] && args[1]?.isKind(SyntaxKind.SpreadElement);

  if (placeholder && hasLayer && !exposesLeadingSpread) {
    target.removeArgument(placeholder);
  }
});

type SyntaxTree = [number, string | ReadonlyArray<SyntaxTree>];

// Compares parsed structure, so formatting and trailing commas do not conflict.
const expressionStructure = (value: string): SyntaxTree | string => {
  const source = ts.createSourceFile(
    "expression.ts",
    `const value = ${value};`,
    ts.ScriptTarget.Latest,
    true,
  );

  const statement = source.statements[0];

  if (!statement || !ts.isVariableStatement(statement)) return value;
  const expression = statement.declarationList.declarations[0]?.initializer;

  const leaf = (node: ts.Node) =>
    ts.isStringLiteral(node) ? node.text : node.getText(source);

  const syntax = (node: ts.Node): SyntaxTree => {
    const children = node.getChildren(source);

    const withoutTrailingComma =
      node.kind === ts.SyntaxKind.SyntaxList &&
      children.at(-1)?.kind === ts.SyntaxKind.CommaToken
        ? children.slice(0, -1)
        : children;

    return [
      node.kind,
      withoutTrailingComma.length > 0
        ? withoutTrailingComma.map(syntax)
        : leaf(node),
    ];
  };

  return expression ? syntax(expression) : value;
};

// Later properties win. An opaque spread or computed key can supply the field at runtime.
const objectFieldValue = (
  object: ts.ObjectLiteralExpression,
  field: string,
): ts.Expression | "unknown" | undefined => {
  for (const property of object.properties.toReversed()) {
    if (ts.isSpreadAssignment(property)) {
      if (!ts.isObjectLiteralExpression(property.expression)) return "unknown";
      const value = objectFieldValue(property.expression, field);

      if (value !== undefined) return value;
      continue;
    }

    const name = property.name;
    const key = ts.isComputedPropertyName(name) ? name.expression : name;

    if (
      ts.isStringLiteralLike(key) ||
      ts.isNumericLiteral(key) ||
      (ts.isIdentifier(key) && !ts.isComputedPropertyName(name))
    ) {
      if (key.text !== field) continue;

      return ts.isPropertyAssignment(property)
        ? property.initializer
        : "unknown";
    }

    return "unknown";
  }

  return undefined;
};

const applyTsObjectField = Effect.fnUntraced(function* (
  sourceFile: SourceFile,
  op: TsObjectFieldOp,
) {
  const objectLiteral = pipe(
    findTargetCall(sourceFile, op),
    Option.flatMap(({ call }) =>
      Option.fromUndefinedOr(
        call
          .getArguments()
          .find((arg) => arg.isKind(SyntaxKind.ObjectLiteralExpression)),
      ),
    ),
    Option.map((arg) => arg.asKindOrThrow(SyntaxKind.ObjectLiteralExpression)),
  );

  if (Option.isNone(objectLiteral))
    return yield* new ApplyError({
      message: `Could not find \`${describeCompositionTarget(op)}\` during TypeScript composition.`,
    });

  const existingValue = objectFieldValue(
    objectLiteral.value.compilerNode,
    op.field,
  );

  if (existingValue !== undefined) {
    if (
      existingValue !== "unknown" &&
      Equal.equals(
        expressionStructure(existingValue.getText()),
        expressionStructure(op.value),
      )
    ) {
      return;
    }

    return yield* new ApplyError({
      message: `Conflicting value for ${op.targetVariable}.${op.field} during TypeScript composition.`,
    });
  }

  objectLiteral.value.addPropertyAssignment({
    name: op.field,
    initializer: op.value,
  });
});

const applyTsJsxSlot = Effect.fnUntraced(function* (
  sourceFile: SourceFile,
  op: TsJsxSlotOp,
  previousContents: Map<string, string>,
) {
  const text = sourceFile.getFullText();
  const marker = findJsxSlotMarker(sourceFile, op.slotId);

  if (!marker) {
    return yield* new ApplyError({
      message: `Could not find JSX slot ${jsxSlotMarker(op.slotId)} during TypeScript composition.`,
    });
  }

  const markerEnd = marker.getEnd();
  const parent = marker.getParent();

  const children =
    (
      parent.asKind(SyntaxKind.JsxElement) ??
      parent.asKind(SyntaxKind.JsxFragment)
    )?.getJsxChildren() ?? [];

  const markerIndex = children.findIndex((child) => child === marker);
  const slotChildren = children.slice(markerIndex + 1);

  const nextMarkerIndex = slotChildren.findIndex(
    (child) =>
      child.getKind() === SyntaxKind.JsxExpression &&
      isJsxSlotMarker(child.asKindOrThrow(SyntaxKind.JsxExpression)),
  );

  const boundedSlotChildren =
    nextMarkerIndex === -1
      ? slotChildren
      : slotChildren.slice(0, nextMarkerIndex);

  const existingChild = boundedSlotChildren.find(
    (child) => child.getText().trim() === op.content.trim(),
  );

  if (existingChild !== undefined) {
    previousContents.set(op.slotId, op.content);

    return;
  }

  const previousContent = previousContents.get(op.slotId);

  const previousChild = boundedSlotChildren.find(
    (child) => child.getText().trim() === previousContent?.trim(),
  );

  const insertPos =
    previousContent !== undefined && previousChild !== undefined
      ? previousChild.getEnd()
      : markerEnd;

  const newText = `${text.slice(0, insertPos)}\n        ${op.content}${text.slice(insertPos)}`;
  sourceFile.replaceWithText(newText);
  previousContents.set(op.slotId, op.content);
});

const applyOperation = (
  composition: {
    sourceFile: SourceFile;
    previousJsxSlotContents: Map<string, string>;
  },
  operation: TypeScriptCompositionOperation,
) =>
  Match.valueTags(operation, {
    "ts-add-import": (importOp) =>
      Effect.sync(() => applyTsAddImport(composition.sourceFile, importOp)),
    "ts-append-call-arg": (appendOp) =>
      applyTsAppendCallArg(composition.sourceFile, appendOp),
    "ts-object-field": (fieldOp) =>
      applyTsObjectField(composition.sourceFile, fieldOp),
    "ts-jsx-slot": (slotOp) =>
      applyTsJsxSlot(
        composition.sourceFile,
        slotOp,
        composition.previousJsxSlotContents,
      ),
  });

// These Effect constructors return an empty service context. An imported or
// mutable Layer may provide services that this file cannot identify.
const providesNoServices = (sourceFile: SourceFile, arg: Node) => {
  const declaration = arg.isKind(SyntaxKind.Identifier)
    ? sourceFile.getVariableDeclaration(arg.getText())
    : undefined;

  const value =
    declaration?.getVariableStatement()?.getDeclarationKind() ===
    VariableDeclarationKind.Const
      ? declaration.getInitializer()
      : arg;

  return (
    value?.getText() === "Layer.empty" ||
    value?.asKind(SyntaxKind.CallExpression)?.getExpression().getText() ===
      "Layer.effectDiscard"
  );
};

const matchesRequiredCall = (sourceFile: SourceFile, guard: RequiredCall) => {
  const initializer = sourceFile
    .getVariableDeclaration(guard.targetVariable)
    ?.getInitializer();

  if (!initializer) return false;

  const identifiers = initializer.getDescendantsOfKind(SyntaxKind.Identifier);

  for (const [name, from] of Object.entries(guard.namedImports ?? {})) {
    if (!identifiers.some((identifier) => identifier.getText() === name))
      continue;

    const imported = sourceFile
      .getImportDeclarations()
      .some(
        (decl) =>
          !decl.isTypeOnly() &&
          decl.getModuleSpecifierValue() === from &&
          decl
            .getNamedImports()
            .some(
              (binding) =>
                !binding.isTypeOnly() &&
                binding.getName() === name &&
                (binding.getAliasNode()?.getText() ?? name) === name,
            ),
      );

    if (!imported) return false;
  }

  const call = initializer.asKind(SyntaxKind.CallExpression);

  if (
    call &&
    guard.namedImports?.["Layer"] === "effect" &&
    guard.functionName === "Layer.mergeAll" &&
    call.getExpression().getText() === guard.functionName
  ) {
    const supplied = call.getArguments().map((arg) => ({
      expression: expressionStructure(arg.getText()),
      optional: providesNoServices(sourceFile, arg),
    }));

    return guard.argumentLists.some((required) => {
      const expected = required.map(expressionStructure);
      let index = 0;

      for (const arg of supplied) {
        if (Equal.equals(arg.expression, expected[index])) index++;
        else if (!arg.optional) return false;
      }

      return index === expected.length;
    });
  }

  const actual = expressionStructure(initializer.getText());

  return guard.argumentLists.some((args) =>
    Equal.equals(
      actual,
      expressionStructure(`${guard.functionName}(${args.join(", ")})`),
    ),
  );
};

/** @internal */
export const findMissingCompositionTargets = <T extends CompositionTarget>(
  contents: string,
  targets: ReadonlyArray<T>,
): ReadonlyArray<T> => {
  const sourceFile = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
  }).createSourceFile("temp.ts", contents);

  return targets.filter((target) =>
    Option.isNone(findTargetCall(sourceFile, target)),
  );
};

/** @internal */
export const composeTypeScript: (
  path: string,
  contents: string,
  operations: ReadonlyArray<TypeScriptCompositionOperation>,
) => Effect.Effect<string, ApplyError> = Effect.fnUntraced(
  function* (_path, contents, operations) {
    const project = new Project({
      useInMemoryFileSystem: true,
      skipAddingFilesFromTsConfig: true,
      manipulationSettings: {
        indentationText: IndentationText.TwoSpaces,
        newLineKind: NewLineKind.LineFeed,
        quoteKind: QuoteKind.Double,
      },
    });

    const sourceFile = project.createSourceFile(
      operations.some(Predicate.isTagged("ts-jsx-slot"))
        ? "temp.tsx"
        : "temp.ts",
      contents,
    );

    const composition = {
      sourceFile,
      previousJsxSlotContents: new Map<string, string>(),
    };

    yield* Effect.forEach(
      operations,
      (operation) => applyOperation(composition, operation),
      { discard: true },
    );

    return sourceFile.getFullText();
  },
  // ts-morph throws when a manipulation does not fit the existing syntax.
  (effect, path) =>
    Effect.catchDefect(effect, (cause) =>
      Effect.fail(
        new ApplyError({
          message: `Could not compose TypeScript in ${path}`,
          cause,
        }),
      ),
    ),
);

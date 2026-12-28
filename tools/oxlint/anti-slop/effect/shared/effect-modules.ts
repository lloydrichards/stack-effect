import type { ESTree } from "@oxlint/plugins";
export { resolveVariable as resolveIdentifier } from "../../shared/scope.ts";

/** Strip parentheses, type assertions and instantiation expressions from an expression. */
export function unwrapExpression(expression: ESTree.Expression): ESTree.Expression {
	let current = expression;
	while (
		current.type === "ParenthesizedExpression" ||
		current.type === "TSAsExpression" ||
		current.type === "TSSatisfiesExpression" ||
		current.type === "TSTypeAssertion" ||
		current.type === "TSNonNullExpression" ||
		current.type === "TSInstantiationExpression"
	) {
		current = current.expression;
	}
	return current;
}

/** Like {@link unwrapExpression}, for any node. */
export function unwrapNode(node: ESTree.Node): ESTree.Node {
	let current = node;
	while (
		current.type === "ParenthesizedExpression" ||
		current.type === "TSAsExpression" ||
		current.type === "TSSatisfiesExpression" ||
		current.type === "TSTypeAssertion" ||
		current.type === "TSNonNullExpression" ||
		current.type === "TSInstantiationExpression"
	) {
		current = current.expression;
	}
	return current;
}

/** The name of a non-computed property key, or null. */
export function keyName(key: ESTree.Node): string | null {
	if (key.type === "Identifier" || key.type === "PrivateIdentifier") { return key.name; }
	if (key.type === "Literal" && typeof key.value === "string") { return key.value; }
	return null;
}

const skippedKeys: ReadonlySet<string> = new Set(["parent", "loc", "range", "start", "end"]);

const isNode = (value: unknown): value is ESTree.Node =>
	typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";

/** Visit every descendant of `node`. Return false from `visit` to skip a node's children. */
export function walk(node: ESTree.Node, visit: (node: ESTree.Node) => boolean): void {
	if (!visit(node)) { return; }
	for (const [key, value] of Object.entries(node)) {
		if (skippedKeys.has(key)) { continue; }
		if (Array.isArray(value)) {
			for (const item of value) {
				if (isNode(item)) { walk(item, visit); }
			}
		} else if (isNode(value)) {
			walk(value, visit);
		}
	}
}

/** A function expression, arrow, or declaration. */
export type FunctionNode = ESTree.ArrowFunctionExpression | ESTree.Function;

/** Whether `node` is a function expression, arrow, or declaration. */
export const isFunction = (node: ESTree.Node | null | undefined): node is FunctionNode =>
	node?.type === "ArrowFunctionExpression" ||
	node?.type === "FunctionExpression" ||
	node?.type === "FunctionDeclaration";

/** The return statements of a function body, without descending into nested functions. */
export function ownReturns(body: ESTree.Node): readonly ESTree.ReturnStatement[] {
	const returns: ESTree.ReturnStatement[] = [];
	walk(body, (node) => {
		if (node !== body && isFunction(node)) { return false; }
		if (node.type === "ReturnStatement") { returns.push(node); }
		return true;
	});
	return returns;
}

/** The expressions a function produces: its expression body or the arguments of its own returns. */
export function returnedExpressions(fn: FunctionNode): readonly ESTree.Expression[] {
	if (fn.body === null) { return []; }
	if (fn.body.type !== "BlockStatement") { return [fn.body]; }
	return ownReturns(fn.body).flatMap((statement) => (statement.argument === null ? [] : [statement.argument]));
}

const isPipeMember = (node: ESTree.Node): node is ESTree.MemberExpression =>
	node.type === "MemberExpression" &&
	!node.computed &&
	node.property.type === "Identifier" &&
	node.property.name === "pipe";

/** For `x.pipe(...)`, the receiver `x`; otherwise null. */
export function pipeReceiver(node: ESTree.Node): ESTree.Expression | null {
	if (node.type !== "CallExpression") { return null; }
	const callee = unwrapExpression(node.callee);
	return isPipeMember(callee) ? unwrapExpression(callee.object) : null;
}

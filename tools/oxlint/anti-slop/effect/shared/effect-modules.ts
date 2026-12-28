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

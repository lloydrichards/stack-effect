import { defineRule, type ESTree } from "@oxlint/plugins";

const equalityOperators = new Set(["==", "===", "!=", "!=="]);

export const preferEffectMatchRule = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Use Match from Effect for chained literal ternaries over the same value.",
		},
		messages: {
			preferMatch:
				"Use Match from Effect instead of a chained literal ternary.",
		},
	},
	createOnce(context) {
		const isLiteral = (node: ESTree.Node): boolean =>
			node.type === "Literal" ||
			(node.type === "TemplateLiteral" && node.expressions.length === 0);

		const comparedValue = (node: ESTree.Expression): string | undefined => {
			if (
				node.type !== "BinaryExpression" ||
				!equalityOperators.has(node.operator)
			) {
				return undefined;
			}
			if (isLiteral(node.left)) return context.sourceCode.getText(node.right);
			if (isLiteral(node.right)) return context.sourceCode.getText(node.left);
			return undefined;
		};

		return {
			ConditionalExpression(node) {
				if (node.parent?.type === "ConditionalExpression" && node.parent.alternate === node) return;
				let previous = comparedValue(node.test);
				let next = node.alternate;

				while (next.type === "ConditionalExpression") {
					const current = comparedValue(next.test);
					if (current !== undefined && current === previous) {
						context.report({ node: next, messageId: "preferMatch" });
						return;
					}
					previous = current;
					next = next.alternate;
				}
			},
		};
	},
});

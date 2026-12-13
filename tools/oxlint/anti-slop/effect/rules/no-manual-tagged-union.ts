import { defineRule, type ESTree } from "@oxlint/plugins";

import { isStringLiteral, propertyName } from "../shared/tagged-values.ts";

const literalTag = (type: ESTree.TSType): string | undefined => {
	if (type.type === "TSParenthesizedType") {
		return literalTag(type.typeAnnotation);
	}
	if (type.type === "TSIntersectionType") {
		return type.types.map(literalTag).find((tag) => tag !== undefined);
	}
	if (type.type !== "TSTypeLiteral") return undefined;

	for (const member of type.members) {
		if (
			member.type !== "TSPropertySignature" ||
			propertyName(member) !== "_tag"
		) {
			continue;
		}
		const annotation = member.typeAnnotation?.typeAnnotation;
		if (
			annotation?.type === "TSLiteralType" &&
			isStringLiteral(annotation.literal)
		) {
			return annotation.literal.value;
		}
	}
	return undefined;
};

export const noManualTaggedUnionRule = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Define internal tagged unions with Data.TaggedEnum or derive them from a Schema.",
		},
		messages: {
			manualUnion:
				"Use Data.TaggedEnum for internal variants or derive this tagged union from a Schema.",
		},
	},
	createOnce(context) {
		return {
			TSUnionType(node) {
				const tags = node.types
					.map(literalTag)
					.filter((tag) => tag !== undefined);
				if (new Set(tags).size < 2) return;
				context.report({ node, messageId: "manualUnion" });
			},
		};
	},
});

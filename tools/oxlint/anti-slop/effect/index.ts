import { withModes } from "../modes/wrap.ts";
import { eslintCompatPlugin } from "@oxlint/plugins";

import { noTestCodeInSrcRule } from "./rules/no-test-code-in-src.ts";
import { noStaticEffectServiceForwardersRule } from "./rules/no-static-effect-service-forwarders.ts";
import { preferYieldServiceRule } from "./rules/prefer-yield-service.ts";
import { noRedactedTelemetry } from "./rules/no-redacted-telemetry.ts";
import { noRedactedOutput } from "./rules/no-redacted-output.ts";
import { noOrDieInServiceConstructionRule } from "./rules/no-ordie-in-service-construction.ts";
import { noUnboundedBuffer } from "./rules/no-unbounded-buffer.ts";
import { noInlineSchemaTypeInExportsRule } from "./rules/no-inline-schema-type-in-exports.ts";
import { noManualEffectErrorTagRule } from "./rules/no-manual-effect-error-tag.ts";
import { noManualTagComparisonRule } from "./rules/no-manual-tag-comparison.ts";
import { noManualTaggedConstructionRule } from "./rules/no-manual-tagged-construction.ts";
import { noManualTaggedUnionRule } from "./rules/no-manual-tagged-union.ts";
import { noUnboundedRetryRule } from "./rules/no-unbounded-retry.ts";
import { noNetworkInTransaction } from "./rules/no-network-in-transaction.ts";
import { noDetachedFiber } from "./rules/no-detached-fiber.ts";
import { noServiceConstructorImportsRule } from "./rules/no-service-constructor-imports.ts";
import { preferEffectMatchRule } from "./rules/prefer-effect-match.ts";
import { requireNamedEffectFnRule } from "./rules/require-named-effect-fn.ts";
import { throwInEffectGenRule } from "./rules/throw-in-effect-gen.ts";

/** Opt-in Oxlint rules for Effect service and Layer architecture. */
const antiSlopEffectPlugin = eslintCompatPlugin({
	meta: { name: "anti-slop-effect" },
	rules: {
		"no-unbounded-buffer": noUnboundedBuffer,
		"no-ordie-in-service-construction": noOrDieInServiceConstructionRule,
		"no-redacted-output": noRedactedOutput,
		"no-redacted-telemetry": noRedactedTelemetry,
		"prefer-yield-service": preferYieldServiceRule,
		"no-static-effect-service-forwarders": noStaticEffectServiceForwardersRule,
		"no-test-code-in-src": noTestCodeInSrcRule,
		"no-inline-schema-type-in-exports": noInlineSchemaTypeInExportsRule,
		"no-manual-effect-error-tag": noManualEffectErrorTagRule,
		"no-manual-tag-comparison": noManualTagComparisonRule,
		"no-manual-tagged-construction": noManualTaggedConstructionRule,
		"no-manual-tagged-union": noManualTaggedUnionRule,
		"no-unbounded-retry": noUnboundedRetryRule,
		"no-network-in-transaction": noNetworkInTransaction,
		"no-detached-fiber": noDetachedFiber,
		"no-service-constructor-imports": noServiceConstructorImportsRule,
		"prefer-effect-match": preferEffectMatchRule,
		"require-named-effect-fn": requireNamedEffectFnRule,
		"throw-in-effect-gen": throwInEffectGenRule,
	},
});

export default withModes(antiSlopEffectPlugin);

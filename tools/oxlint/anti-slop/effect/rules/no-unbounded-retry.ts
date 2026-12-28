// Ported from cevr/effect-oxlint's `no-unbounded-retry` (https://github.com/cevr/effect-oxlint, MIT,
// oxlint-plugin-effect 0.32.4). This version also accepts the bounds Effect 4.1 offers: `Schedule.upTo`,
// `Schedule.max` with a bounded schedule, bounded schedule constructors, and a later `Effect.timeout`.
import { memberWritten, resolveConst, wrapped } from "../shared/static-values.ts";
import { defineRule } from "@oxlint/plugins";

import type { ESTree, SourceCode } from "@oxlint/plugins";

import { effectMethod, isEffectPipe } from "../shared/effect-method.ts";
import { keyName, unwrapExpression, unwrapNode } from "../shared/effect-modules.ts";

/** What the rule can tell about whether a schedule stops on its own. */
type Bound = "bounded" | "unbounded" | "unknown";

/** Constructors whose schedules recur forever. */
const unboundedConstructors: ReadonlySet<string> = new Set(["cron", "exponential", "fibonacci", "fixed", "spaced", "windowed"]);

/** Constructors whose schedules stop after a count or a duration. */
const boundedConstructors: ReadonlySet<string> = new Set(["duration", "during", "recurs"]);

/** Combinators that keep recurring only while every schedule recurs, so one bounded schedule bounds them all. */
const intersections: ReadonlySet<string> = new Set(["max"]);

/** Combinators that keep recurring while any schedule recurs, so every schedule must be bounded. */
const unions: ReadonlySet<string> = new Set(["concat", "min"]);

/** Combinators that bound the schedule they are applied to. `take` is the Effect 3 name. */
const limits: ReadonlySet<string> = new Set(["take", "upTo"]);

/** Effect operators that bound the elapsed time of everything before them in a pipeline. */
const timeouts: ReadonlySet<string> = new Set(["timeout", "timeoutOption", "timeoutOrElse"]);

/** The expression arguments of a call, or null when one is a spread. */
function expressionArguments(call: ESTree.CallExpression): readonly ESTree.Expression[] | null {
	const expressions: ESTree.Expression[] = [];
	for (const argument of call.arguments) {
		if (argument.type === "SpreadElement") { return null; }
		expressions.push(argument);
	}
	return expressions;
}

/** The value of a non-computed property of an object literal, or null. */
function propertyValue(object: ESTree.ObjectExpression, name: string): ESTree.Expression | null {
	for (const property of object.properties) {
		if (property.type === "Property" && !property.computed && keyName(property.key) === name) { return property.value; }
	}
	return null;
}

const both = (bounds: readonly Bound[]): Bound => {
	if (bounds.includes("bounded")) { return "bounded"; }
	return bounds.includes("unknown") ? "unknown" : "unbounded";
};

const every = (bounds: readonly Bound[]): Bound => {
	if (bounds.includes("unbounded")) { return "unbounded"; }
	return bounds.includes("unknown") ? "unknown" : "bounded";
};

/** Whether a `Schedule.upTo` options argument names a limit. Options the rule cannot read count as one. */
function limitsSchedule(source: SourceCode, options: ESTree.Expression | undefined): boolean {
	if (options === undefined) { return false; }
	const value = resolveConst(source, options);
	if (value.type !== "ObjectExpression") { return true; }
	if (value.properties.some((property) => property.type === "SpreadElement" || property.computed)) { return true; }
	return propertyValue(value, "times") !== null || propertyValue(value, "duration") !== null;
}

/** Apply `Schedule.<member>(...args)` to a schedule with bound `current`. Other combinators keep the bound. */
function applyCombinator(source: SourceCode, current: Bound, member: string, args: readonly ESTree.Expression[]): Bound {
	if (limits.has(member)) { return limitsSchedule(source, args[0]) ? "bounded" : current; }
	const others = args.map((argument) => scheduleBound(source, argument));
	if (intersections.has(member)) { return both([current, ...others]); }
	if (unions.has(member)) { return every([current, ...others]); }
	return current;
}

/** Apply one `.pipe` step to the bound of the schedule before it. A step that is not a Schedule combinator is unknown. */
function applyStep(source: SourceCode, current: Bound, step: ESTree.Expression): Bound {
	const resolved = resolveConst(source, step);
	// A point-free combinator such as `Schedule.jittered` keeps the bound.
	if (resolved.type !== "CallExpression") {
		return effectMethod(source, resolved, "Schedule") ? current : "unknown";
	}
	const member = effectMethod(source, resolveConst(source, resolved.callee), "Schedule");
	if (!member) { return "unknown"; }
	const args = expressionArguments(resolved);
	return args === null ? "unknown" : applyCombinator(source, current, member, args);
}

/** Whether a schedule expression stops on its own. */
function scheduleBound(source: SourceCode, expression: ESTree.Expression): Bound {
	const node = resolveConst(source, expression);
	const constant = effectMethod(source, node, "Schedule");
	if (constant === "forever") { return "unbounded"; }
	if (constant === "once") { return "bounded"; }
	if (node.type !== "CallExpression") { return "unknown"; }

	const callee = unwrapExpression(node.callee);
	if (callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier" && callee.property.name === "pipe") {
		const args = expressionArguments(node);
		if (args === null || callee.object.type === "Super") { return "unknown"; }
		return args.reduce<Bound>((bound, step) => applyStep(source, bound, step), scheduleBound(source, callee.object));
	}

	const member = effectMethod(source, resolveConst(source, callee), "Schedule");
	if (!member) { return "unknown"; }
	if (unboundedConstructors.has(member)) { return "unbounded"; }
	if (boundedConstructors.has(member)) { return "bounded"; }
	const args = expressionArguments(node);
	const [self, ...rest] = args ?? [];
	if (self && (member === "min" || member === "max")) {
		const schedules = resolveConst(source, self);
		if (schedules.type === "ArrayExpression" && schedules.elements.length > 0) {
			const binding = wrapped(schedules).parent;
			if (binding?.type === "VariableDeclarator" && binding.id.type === "Identifier" &&
				memberWritten(source, binding.id, node.range[0])) { return "unknown"; }
			const bounds = schedules.elements.map((item): Bound =>
				item === null || item.type === "SpreadElement" ? "unknown" : scheduleBound(source, item));
			return member === "max" ? both(bounds) : every(bounds);
		}
	}
	// Data-first combinators take the schedule first: `Schedule.upTo(schedule, { times: 3 })`.
	if (self && member === "jittered") { return scheduleBound(source, self); }
	if (self === undefined || rest.length === 0) { return "unknown"; }
	return applyCombinator(source, scheduleBound(source, self), member, rest);
}

/** The retry policy argument of an Effect, Stream, or HttpClient retry call, and whether a timeout may bound it. */
interface RetryCall {
	readonly policy: ESTree.Expression;
	readonly timeoutApplies: boolean;
	readonly transient: boolean;
}

function retryCall(call: ESTree.CallExpression, source: SourceCode): RetryCall | null {
	const callee = resolveConst(source, call.callee);
	const effectMember = effectMethod(source, callee);
	const httpMember = effectMethod(source, callee, "http/HttpClient");
	let arity: number | null = null;
	if (effectMember === "retry") { arity = 1; }
	else if (effectMember === "retryOrElse") { arity = 2; }
	else if (effectMethod(source, callee, "Stream") === "retry" || httpMember === "retry" || httpMember === "retryTransient") { arity = 1; }
	if (arity === null) { return null; }
	const args = expressionArguments(call);
	if (args === null || args.length < arity) { return null; }
	// The data-first form takes the effect, stream, or client first.
	const policy = args.length === arity ? args[0] : args[1];
	if (policy === undefined) { return null; }
	return { policy, timeoutApplies: effectMember !== undefined, transient: httpMember === "retryTransient" };
}

function policyBound(source: SourceCode, retry: RetryCall): Bound {
	const value = resolveConst(source, retry.policy);
	if (value.type !== "ObjectExpression") { return scheduleBound(source, value); }
	if (value.properties.some((property) => property.type === "SpreadElement" || property.computed)) { return "unknown"; }
	if (propertyValue(value, "times") !== null) { return "bounded"; }
	const schedule = propertyValue(value, "schedule");
	if (schedule) { return scheduleBound(source, schedule); }
	// HttpClient.retryTransient defaults to Schedule.forever.
	return retry.transient ? "unbounded" : "unknown";
}

const isPipeMember = (callee: ESTree.Node): boolean =>
	(callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier" && callee.property.name === "pipe");

/** Whether a call's arguments after the first run as a pipeline: `Effect.fn(body, ...steps)` or `Effect.fn("name")(body, ...steps)`. */
function isEffectFnPipeline(call: ESTree.CallExpression, source: SourceCode): boolean {
	const callee = unwrapExpression(call.callee);
	const fn = callee.type === "CallExpression" ? unwrapExpression(callee.callee) : callee;
	const member = effectMethod(source, resolveConst(source, fn));
	return member === "fn" || member === "fnUntraced";
}

/** Whether `node` is a data-first timeout of `inner`: `Effect.timeout(inner, "5 seconds")`. */
function isTimeoutOf(node: ESTree.CallExpression, inner: ESTree.Node, source: SourceCode): boolean {
	const member = effectMethod(source, resolveConst(source, node.callee));
	return member !== undefined && timeouts.has(member) && node.arguments.length >= 2 && node.arguments[0] === inner;
}

/** Whether a later step of the pipeline that `call` runs in is an Effect timeout. */
function hasLaterTimeout(call: ESTree.CallExpression, source: SourceCode): boolean {
	const isTimeoutStep = (step: ESTree.Argument): boolean => {
		if (step.type === "SpreadElement") { return false; }
		const value = resolveConst(source, step);
		if (value.type !== "CallExpression") { return false; }
		const member = effectMethod(source, resolveConst(source, value.callee));
		return member !== undefined && timeouts.has(member);
	};
	let current: ESTree.Node = call;
	for (;;) {
		let parent: ESTree.Node | null = current.parent;
		while (parent !== null && unwrapNode(parent) !== parent) {
			current = parent;
			parent = parent.parent;
		}
		if (parent === null) { return false; }
		if (parent.type === "MemberExpression" && parent.object === current && isPipeMember(parent)) {
			const pipeCall: ESTree.Node | null = parent.parent;
			if (pipeCall?.type !== "CallExpression" || pipeCall.callee !== parent) { return false; }
			if (pipeCall.arguments.some(isTimeoutStep)) { return true; }
			current = pipeCall;
			continue;
		}
		if (parent.type !== "CallExpression") { return false; }
		if (isTimeoutOf(parent, current, source)) { return true; }
		const index = parent.arguments.findIndex((argument) => argument === current);
		if (index < 0) { return false; }
		const callee = unwrapExpression(parent.callee);
		if (!isPipeMember(callee) && !isEffectPipe(source, resolveConst(source, callee)) && !isEffectFnPipeline(parent, source)) { return false; }
		if (parent.arguments.slice(index + 1).some(isTimeoutStep)) { return true; }
		current = parent;
	}
}

/** Require retry policies to stop after a number of attempts or an elapsed time. */
export const noUnboundedRetryRule = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Require Effect retry policies to have an attempt or duration bound.",
		},
		messages: {
			unboundedRetry:
				"This retry never gives up. Bound it with `times`, `Schedule.upTo({ times })` or `Schedule.upTo({ duration })`, `Schedule.max([schedule, Schedule.recurs(n)])`, or a later `Effect.timeout`.",
		},
	},
	create(context) {
		const source = context.sourceCode;

		return {
			CallExpression(node) {
				const retry = retryCall(node, source);
				if (retry === null) { return; }
				if (policyBound(source, retry) !== "unbounded") { return; }
				if (retry.timeoutApplies && hasLaterTimeout(node, source)) { return; }
				context.report({ node, messageId: "unboundedRetry" });
			},
		};
	},
});

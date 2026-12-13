import {
  ChatMessage,
  ChatStepLimit,
  type ChatStreamPart,
} from "@repo/domain/Chat";
import {
  Array as Arr,
{{stack:#if telemetryMetrics}}  Cause,
{{stack:/if}}  Console,
  Effect,
{{stack:#if telemetryMetrics}}  Exit,
{{stack:/if}}  Match,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}  Option,
  Schema,
  Stdio,
  Stream,
  String,
} from "effect";
import { Argument, Command } from "effect/cli";
import type { ChatCommandConfiguration as Configuration } from "../chat/ChatCommand";
import {
  ChatCommandConfiguration,
  ChatCommandDependencies,
} from "../chat/ChatCommandConfiguration";
import { TerminalChatDriver } from "../chat/ChatDriver";

class ChatCommandInputError extends Schema.TaggedError<
  ChatCommandInputError,
  { readonly brand: unique symbol }
>()("ChatCommandInputError", { message: Schema.String }) {}

const message = Argument.String("message").pipe(
  Argument.withSchema(Schema.NonEmptyString),
  Argument.withDescription("Message to send to the assistant"),
  Argument.optional,
);

const askSystemPrompt = String.stripMargin(`
    |You are running inside a non-interactive command-line ask command.
    |Produce command output, not a conversation.
    |Return exactly one complete response to the user's request, then stop.
    |Do not invite the user to continue chatting.
    |Do not offer further help.
    |Do not ask follow-up questions unless required for safety or correctness.
    |If the user's entire request is a greeting, return only a brief greeting and no other sentence.
    |Be concise and direct.
  `);

{{stack:#if telemetryMetrics}}const askInvocations = Metric.counter("cli.ask.invocations", {
  incremental: true,
});
const askDuration = Metric.timer("cli.ask.duration");

const askOutcome = (
  exit: Exit.Exit<unknown, unknown>,
  reportedError: boolean,
) => {
  if (Exit.isSuccess(exit)) return reportedError ? "reported_error" : "success";
  return Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failure";
};

{{stack:/if}}const failCommand = (message: string{{stack:#if telemetryMetrics}}, reportFailure: () => void{{stack:/if}}) =>
  Console.error(message).pipe(
    Effect.andThen(
      Effect.sync(() => {
        process.exitCode = 1;
{{stack:#if telemetryMetrics}}        reportFailure();
{{stack:/if}}      }),
    ),
{{stack:#if telemetryTraces}}    Effect.andThen(Effect.annotateCurrentSpan({ "cli.exit_code": 1 })),
{{stack:/if}}  );

const writePart = (part: ChatStreamPart{{stack:#if telemetryMetrics}}, reportFailure: () => void{{stack:/if}}) =>
  Match.value(part).pipe(
    Match.tag("text", ({ delta }) =>
      Stdio.Stdio.use((stdio) =>
        Stream.make(delta).pipe(Stream.run(stdio.stdout())),
      ),
    ),
    Match.when({ _tag: "finish", reason: ChatStepLimit.reason }, () =>
      failCommand(ChatStepLimit.message{{stack:#if telemetryMetrics}}, reportFailure{{stack:/if}}),
    ),
    Match.tag("error", ({ message }) => failCommand(message{{stack:#if telemetryMetrics}}, reportFailure{{stack:/if}})),
    Match.tag(
      "reasoning",
      "tool-start",
      "tool-success",
      "tool-failure",
      "finish",
      () => Effect.void,
    ),
    Match.exhaustive,
  );

const makeAskCommand = <Config extends Command.Command.Config, R>(
  configuration: Configuration<Config, R>,
) =>
  Command.make(
    "ask",
    { message, flags: configuration.flags },
    ({ message, flags }) =>
      {{stack:#if telemetryMetrics}}Effect.suspend(() => {
        let reportedError = false;
        const reportFailure = () => {
          reportedError = true;
        };
        return {{stack:/if}}Effect.gen(function* () {
        const action = yield* configuration.resolve(flags, "ask");
        if (action._tag === "handled") return;
        if (Option.isNone(message) && !action.providesInput) {
          return yield* new ChatCommandInputError({
            message: "Provide a message or select an input source",
          });
        }
        const driver = yield* TerminalChatDriver;
        yield* driver
          .streamTurn(
            [
              { role: "system", content: askSystemPrompt },
              ...Arr.map(Option.toArray(message), (content) =>
                ChatMessage.make({ role: "user", content }),
              ),
            ],
            action.turnOptions,
            action.inputMessages,
          )
          .pipe(Stream.runForEach({{stack:#if telemetryMetrics}}(part) => {{stack:/if}}writePart{{stack:#if telemetryMetrics}}(part, reportFailure){{stack:/if}}));
      }).pipe(
        Effect.catch((error) => failCommand(error.message{{stack:#if telemetryMetrics}}, reportFailure{{stack:/if}})),
{{stack:#if telemetryMetrics}}        Effect.onExit((exit) => Metric.update(Metric.withAttributes(askInvocations, { outcome: askOutcome(exit, reportedError) }), 1)),
        Effect.trackDuration(askDuration),
{{stack:/if}}{{stack:#if telemetryTraces}}        Effect.withSpan("AskCommand.run"),
{{stack:/if}}{{stack:#if effectOxlint}}        // oxlint-disable-next-line effecttsgo/strict-effect-provide -- The CLI command owns the layer for this invocation.
{{stack:/if}}        Effect.provide(ChatCommandDependencies),
      ){{stack:#if telemetryMetrics}};
      }){{stack:/if}},
  ).pipe(Command.withDescription("Ask the assistant a single question"));

export const ask = makeAskCommand(ChatCommandConfiguration);

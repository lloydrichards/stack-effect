import { Cause, Console, Effect } from "effect";
import { Ansi, Box } from "effect-boxes";
import { CliOutput, Command } from "effect/cli";
import pkg from "../package.json";
import { commandHelp, stackEffectCommand } from "./command";

// Messages along the `cause` chain below `error`, outermost first.
// `Cause.prettyErrors` turns every cause into an `Error` and cuts cycles.
const causeMessages = (error: Error): ReadonlyArray<string> => {
  const { cause } = error;

  return cause instanceof Error ? [cause.message, ...causeMessages(cause)] : [];
};

// Each cause once, skipping any that repeats a message above it.
const causeLines = (error: Error) =>
  [...new Set([error.message, ...causeMessages(error)])]
    .slice(1)
    .flatMap((message) =>
      message.length > 0 ? [`  Caused by: ${message}`] : [],
    );

export const cliProgram = stackEffectCommand.pipe(
  Command.run({ version: pkg.version }),
  Effect.updateService(CliOutput.Formatter, (formatter) => ({
    formatCliError: formatter.formatCliError,
    formatError: formatter.formatError,
    formatErrors: formatter.formatErrors,
    formatVersion: formatter.formatVersion,
    formatHelpDoc: (doc) => formatter.formatHelpDoc(commandHelp(doc)),
  })),
  Effect.catchCause((cause) => {
    if (Cause.hasInterruptsOnly(cause)) {
      const message = Box.vsep(
        [
          Box.text("Interrupted.").pipe(
            Box.annotate(Ansi.combine(Ansi.bold, Ansi.yellow)),
          ),
          Box.text("Goodbye! Come back when you're ready to stack."),
        ],
        1,
        Box.center1,
      ).pipe(
        Box.pad(0, 1),
        Box.border("rounded", { annotation: Ansi.yellow }),
        Box.moveDown(1),
      );

      // Re-raise so runMain's teardown exits with 130 instead of success.
      return Console.log(`\n${Box.renderPrettySync(message)}`).pipe(
        Effect.andThen(Effect.interrupt),
      );
    }

    const message = Cause.prettyErrors(cause)
      .flatMap((error) =>
        error.message.length > 0 ? [error.message, ...causeLines(error)] : [],
      )
      .join("\n");

    return Console.error(
      message.length > 0 ? message : Cause.pretty(cause),
    ).pipe(
      Effect.andThen(
        Effect.sync(() => {
          process.exitCode = 1;
        }),
      ),
    );
  }),
);

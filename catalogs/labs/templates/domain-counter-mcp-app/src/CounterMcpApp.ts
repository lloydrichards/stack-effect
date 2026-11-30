import { Schema } from "effect";
import { Prompt, Tool } from "effect/ai";
import { CounterId, CounterState } from "./Counter";
import { CounterUnavailable } from "./CounterApi";

// The server handles this tool and the app page calls it, so both sides encode
// and decode the same parameters, result, and failure.
export const IncrementCounter = Tool.make("increment_counter", {
  description:
    "Increment a cluster counter by ID and show the counter form with the new count.",
  parameters: Schema.Struct({ id: CounterId }),
  success: CounterState,
  failure: CounterUnavailable,
  toModelOutput: ({ id, count }) => [
    Prompt.textPart({ text: `Counter ${id} is now ${count}.` }),
  ],
});

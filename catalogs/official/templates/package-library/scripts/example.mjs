import { Console, Effect } from "effect";
import { greet } from "{{stack:packageName}}";

await Effect.runPromise(Console.log(greet("Effect")));

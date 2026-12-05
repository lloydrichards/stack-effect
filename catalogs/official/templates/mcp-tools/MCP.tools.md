# Publish MCP tools

Register an Effect toolkit in `McpCapabilities` with `McpServer.toolkit`. Use `Schema.String` for plain text, and use a structured success schema when callers need typed data. Date and Time returns structured data. Math returns a text block. A tool can add model-facing text with `toModelOutput` and keep its structured success payload.

## Handle tool errors

When you call `McpClient.callTool` without a success `schema`, inspect `isError` before reading the content. Decode Effect's error classification from `_meta` when present.

```ts
const info = Schema.decodeUnknownOption(McpSchema.ToolErrorInfo)(
  result._meta?.[McpSchema.TOOL_ERROR_META_KEY],
);
```

`failure` identifies a declared tool error and can include its schema tag. `invalidInput` identifies a parameter error. The client can also receive a JSON-RPC invalid-params error with code `-32602`, for example when an elicitation continuation is invalid. `internal` identifies a server error. Effect returns generic text for an undeclared toolkit failure, including in `failureMode: "return"`. Use the declared failure schema to decode a tool-specific result where the tool returns one. Clients should also handle errors that arrive without Effect metadata.

## Try the workshop examples

In `src/index.ts`, add `Ref` to the Effect import and import the example layers.

```ts
import {
  TimeZoneExample,
  workshopReportSource,
} from "./examples/WorkshopTools";
```

Define the handout inventory beside `McpCapabilities`. Add the two example layers as arguments to the existing `Layer.mergeAll` call.

```ts
const handout = Ref.makeUnsafe(
  Option.some("# Workshop handout\n\nBring your notebook."),
);
```

```ts
TimeZoneExample,
workshopReportSource(Ref.get(handout)),
```

Start the server with your package manager's `dev` script. To run the elicitation example, save this client as `choose-time-zone.ts` in the app directory.

```ts
import { Console, Effect, Layer } from "effect";
import { McpClient, McpProtocol, McpSchema } from "effect/ai";
import { FetchHttpClient } from "effect/http";
import { chooseTimeZone } from "./src/examples/ChooseTimeZone";

const client = McpClient.layerHttp({
  name: "workshop-client",
  version: "0.1.0",
  url: "http://localhost:9009/mcp",
  protocol: McpProtocol.v2026_07_28,
  capabilities: { elicitation: { form: {} } },
}).pipe(Layer.provide(FetchHttpClient.layer));

await Effect.runPromise(
  chooseTimeZone((form) =>
    Console.log(form.message).pipe(
      Effect.as(new McpSchema.ElicitAcceptResult({ action: "accept", content: { timeZone: "UTC" } })),
    ),
  ).pipe(
    Effect.flatMap((result) => Console.log(result.content)),
    Effect.provide(client),
  ),
);
```

Run `bun choose-time-zone.ts`, `npx tsx choose-time-zone.ts`, or `deno run --allow-net choose-time-zone.ts` for your runtime. The example prints the form prompt, sends the keyed answer, and prints `UTC` in a text block. Replace the sample answer with your client's form response. The client sends back the request state if the server supplies it. A decline or cancel completes the call with a text result.

## Select a tool at request time

`workshopReportSource` uses `McpServer.toolSource` to list `workshop_report` while the inventory has a handout. Both discovery and dispatch read the current inventory. Connect the same read operation to your application store to reflect changes as requests arrive.

Call `workshop_report` with `{ "format": "markdown" }`. Read the embedded `text/markdown` resource in the result's `content`. The source checks its own arguments and limits ownership to `workshop_report`. When the handout is removed, the next discovery omits the tool and calls to the old name fail.

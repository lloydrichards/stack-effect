// @effect-diagnostics unstableApiUsage:off This example uses Effect's MCP protocol APIs.
import { Cause, Effect, Layer, Option, Schema } from "effect";
import { McpSchema, McpServer, Tool, Toolkit } from "effect/ai";

const timeZones = ["UTC", "Europe/Zurich", "America/New_York"] as const;
const TimeZoneAnswer = Schema.Struct({ timeZone: Schema.Literals(timeZones) });

const ChooseTimeZone = Tool.make("choose_time_zone", {
  description: "Ask which time zone to use for the workshop schedule.",
  parameters: Tool.EmptyParams,
  success: Schema.String,
  failure: Schema.Union([McpSchema.InputRequired, McpSchema.InvalidParams]),
  dependencies: [McpSchema.McpRequestContext],
});

const TimeZoneToolkit = Toolkit.make(ChooseTimeZone);

const TimeZoneHandlers = TimeZoneToolkit.toLayer(
  TimeZoneToolkit.of({
    choose_time_zone: Effect.fn("WorkshopTools.chooseTimeZone")(function* () {
      const { inputResponses } = yield* McpSchema.McpRequestContext;
      const answer = inputResponses?.["time_zone"];

      if (answer === undefined) {
        return yield* Effect.fail(
          new McpSchema.InputRequired({
            inputRequests: {
              time_zone: {
                method: "elicitation/create",
                params: {
                  mode: "form",
                  message: "Which time zone should the workshop schedule use?",
                  requestedSchema: {
                    type: "object",
                    properties: {
                      timeZone: { type: "string", enum: timeZones },
                    },
                    required: ["timeZone"],
                  },
                },
              },
            },
          }),
        );
      }

      const response = yield* Schema.decodeUnknownEffect(
        McpSchema.ElicitResult,
      )(answer).pipe(
        Effect.mapError(
          () =>
            new McpSchema.InvalidParams({
              message: "Expected an elicitation response.",
            }),
        ),
      );

      if (response.action !== "accept")
        return "Time zone selection declined or canceled.";

      const { timeZone } = yield* Schema.decodeUnknownEffect(TimeZoneAnswer)(
        response.content,
      ).pipe(
        Effect.mapError(
          () =>
            new McpSchema.InvalidParams({
              message: "Choose a time zone from the form.",
            }),
        ),
      );

      return timeZone;
    }),
  }),
);

/** Registers a read-only example that asks the client to choose a time zone. */
export const TimeZoneExample = McpServer.toolkit(TimeZoneToolkit).pipe(
  Layer.provide(TimeZoneHandlers),
);

const ReportParameters = Schema.Struct({ format: Schema.Literal("markdown") });
const WorkshopReport = new McpSchema.Tool({
  name: "workshop_report",
  description: "Get the current workshop handout as a Markdown resource.",
  inputSchema: Schema.decodeUnknownSync(McpSchema.ToolJson)(
    Schema.toJsonSchemaDocument(ReportParameters).schema,
  ),
});

/** Lists and serves a handout only while it is present in the current inventory. */
export const workshopReportSource = (
  readHandout: Effect.Effect<Option.Option<string>>,
) =>
  McpServer.toolSource({
    owns: (name) => name === WorkshopReport.name,
    list: Effect.map(readHandout, (handout) =>
      Option.isSome(handout) ? [WorkshopReport] : [],
    ),
    call: Effect.fn("WorkshopTools.readReport")(function* (_name, payload) {
      yield* Schema.decodeUnknownEffect(ReportParameters)(payload).pipe(
        Effect.mapError(
          () =>
            new McpSchema.InvalidParams({
              message: "Expected format markdown.",
            }),
        ),
      );

      const handout = yield* readHandout;

      if (Option.isNone(handout)) return yield* new Cause.NoSuchElementError();

      return new McpSchema.CallToolResult({
        content: [
          McpSchema.EmbeddedResource.make({
            type: "resource",
            resource: McpSchema.TextResourceContents.make({
              uri: "workshop://handout",
              mimeType: "text/markdown",
              text: handout.value,
            }),
          }),
        ],
      });
    }),
  });

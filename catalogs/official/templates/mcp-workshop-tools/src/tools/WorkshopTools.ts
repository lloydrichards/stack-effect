{{stack:#if runtime=bun}}import { BunFileSystem } from "@effect/platform-bun";{{stack:/if}}{{stack:#if runtime=node}}import { NodeFileSystem } from "@effect/platform-node";{{stack:/if}}{{stack:#if runtime=deno}}import { DenoFileSystem } from "@effect/platform-deno";{{stack:/if}}
import {
  Array as Arr,
  Cause,
  DateTime,
  Effect,
  FileSystem,
  Layer,
{{stack:#if telemetryMetrics}}  Metric,
{{stack:/if}}
  Option,
  Schema,
} from "effect";
import { McpSchema, McpServer, Tool, Toolkit } from "effect/ai";

const agenda = [
  {
    title: "Welcome and setup",
    startsAt: DateTime.makeUnsafe("2027-01-20T14:00:00Z"),
  },
  {
    title: "Group exercise",
    startsAt: DateTime.makeUnsafe("2027-01-20T14:30:00Z"),
  },
];

const timeZones = ["UTC", "Europe/Zurich", "America/New_York"] as const;
const TimeZoneAnswer = Schema.Struct({ timeZone: Schema.Literals(timeZones) });

const GetWorkshopSchedule = Tool.make("get_workshop_schedule", {
  description: "Get the workshop agenda in a time zone chosen by the attendee.",
  parameters: Tool.EmptyParams,
  success: Schema.String,
  failure: Schema.Union([McpSchema.InputRequired, McpSchema.InvalidParams]),
  dependencies: [McpSchema.McpRequestContext],
});

const ScheduleToolkit = Toolkit.make(GetWorkshopSchedule);

{{stack:#if telemetryMetrics}}const workshopElicitation = Metric.counter("mcp.workshop.elicitation", {
  incremental: true,
});
const recordElicitation = (outcome: "requested" | "accepted" | "declined" | "malformed") =>
  Metric.update(Metric.withAttributes(workshopElicitation, { outcome }), 1);

{{stack:/if}}
const ScheduleHandlers = ScheduleToolkit.toLayer(
  ScheduleToolkit.of({
    get_workshop_schedule: Effect.fn("WorkshopTools.schedule")(function* () {
      const { inputResponses } = yield* McpSchema.McpRequestContext;
      const answer = inputResponses?.["time_zone"];

      if (answer === undefined) {
{{stack:#if telemetryMetrics}}        yield* recordElicitation("requested");
{{stack:/if}}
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
{{stack:#if telemetryMetrics}}        Effect.tapError(() => recordElicitation("malformed")),
{{stack:/if}}
        Effect.mapError(
          () =>
            new McpSchema.InvalidParams({
              message: "Expected an elicitation response.",
            }),
        ),
      );

      if (response.action !== "accept") {
{{stack:#if telemetryMetrics}}        yield* recordElicitation("declined");
{{stack:/if}}
        return "Workshop schedule request canceled.";
      }

      const { timeZone } = yield* Schema.decodeUnknownEffect(TimeZoneAnswer)(
        response.content,
      ).pipe(
{{stack:#if telemetryMetrics}}        Effect.tapError(() => recordElicitation("malformed")),
{{stack:/if}}
        Effect.mapError(
          () =>
            new McpSchema.InvalidParams({
              message: "Choose a time zone from the form.",
            }),
        ),
      );

{{stack:#if telemetryMetrics}}      yield* recordElicitation("accepted");
{{stack:/if}}      const entries = Arr.map(agenda, ({ title, startsAt }) => {
        const start = DateTime.format(startsAt, {
          locale: "en-US",
          timeZone,
          dateStyle: "medium",
          timeStyle: "short",
        });

        return `${start} - ${title}`;
      });

      return Arr.join([`Workshop schedule (${timeZone})`, ...entries], "\n");
    }),
  }),
);

const validateHandoutArguments = Schema.decodeUnknownEffect(
  Schema.Record(Schema.String, Schema.Never),
);

const HandoutTool = new McpSchema.Tool({
  name: "get_workshop_handout",
  description: "Read the current workshop handout.",
  inputSchema: { type: "object", additionalProperties: false },
});

/** Publishes the workshop schedule and serves the handout while its file exists. */
export const WorkshopTools = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const readHandout = fs.readFileString("workshop/handout.md").pipe(
      Effect.asSome,
      Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
      Effect.mapError(
        () =>
          new McpSchema.InternalError({
            message: "Could not read the workshop handout.",
          }),
      ),
    );

    return Layer.mergeAll(
      McpServer.toolkit(ScheduleToolkit).pipe(Layer.provide(ScheduleHandlers)),
      McpServer.toolSource({
        owns: (name) => name === HandoutTool.name,
        list: readHandout.pipe(
          Effect.map((handout) =>
            Option.isSome(handout) ? [HandoutTool] : [],
          ),
          Effect.mapError((error) => new McpSchema.McpErrorBase(error)),
        ),
        call: Effect.fn("WorkshopTools.handout")(function* (_name, payload) {
          yield* validateHandoutArguments(payload).pipe(
            Effect.mapError(
              () =>
                new McpSchema.InvalidParams({
                  message: "The handout tool takes no arguments.",
                }),
            ),
          );

          const handout = yield* readHandout;

          if (Option.isNone(handout))
            return yield* new Cause.NoSuchElementError();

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
      }),
    );
  }),
).pipe(Layer.provide({{stack:#if runtime=bun}}BunFileSystem{{stack:/if}}{{stack:#if runtime=node}}NodeFileSystem{{stack:/if}}{{stack:#if runtime=deno}}DenoFileSystem{{stack:/if}}.layer));

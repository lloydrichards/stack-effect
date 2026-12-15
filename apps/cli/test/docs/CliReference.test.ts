import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { OfficialCatalogLayer } from "@repo/catalog-official/service";
import { Effect, Layer, Stdio } from "effect";
import { CliOutput } from "effect/cli";
import { TestConsole } from "effect/testing";
import pkg from "../../package.json";
import { cliProgram } from "../../src/cliProgram";
import { stackEffectCommand } from "../../src/command";
import {
  collectCliReference,
  validateCliReference,
} from "../../src/docs/CliReference";
import { renderCliReferencePages } from "../../src/docs/CliReferenceMarkdown";
import { CatalogProvider } from "../../src/service/CatalogProvider";
import { ConfigureService } from "../../src/service/ConfigureService";

const TestLayer = ConfigureService.layer.pipe(
  Layer.provideMerge(CatalogProvider.authoring),
  Layer.provideMerge(OfficialCatalogLayer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

describe("CLI reference", () => {
  it.effect(
    "shows the same required create inputs in the terminal and the reference",
    () =>
      Effect.gen(function* () {
        yield* cliProgram.pipe(
          Effect.provide(
            Layer.merge(
              Stdio.layerTest({ args: Effect.succeed(["create", "--help"]) }),
              CliOutput.layer(CliOutput.defaultFormatter({ colors: false })),
            ),
          ),
        );
        const terminal = (yield* TestConsole.logLines).join("\n");

        const reference = yield* collectCliReference(
          stackEffectCommand,
          pkg.version,
        );

        const create = reference.commands.find(
          ({ path }) => path[1] === "create",
        );

        const usage =
          "stack-effect create <project-name> --target <spec> [flags]";

        expect(terminal).toContain(usage);
        expect(terminal).toMatch(/project-name string\s+Required\./);
        expect(create?.usage).toBe(usage);
        expect(
          create?.arguments.find((arg) => arg.name === "project-name")
            ?.required,
        ).toBe(true);
        expect(
          create?.flags.find((flag) => flag.name === "target")?.required,
        ).toBe(true);
      }).pipe(Effect.provide(Layer.merge(TestConsole.layer, TestLayer))),
  );

  it.effect("collects the visible command tree from Effect help metadata", () =>
    Effect.gen(function* () {
      const reference = yield* collectCliReference(
        stackEffectCommand,
        pkg.version,
      );

      expect(reference.version).toBe(pkg.version);
      expect(
        reference.commands.map((command) => command.path.join(" ")),
      ).toEqual([
        "stack-effect",
        "stack-effect init",
        "stack-effect create",
        "stack-effect add",
        "stack-effect graph",
        "stack-effect plan",
        "stack-effect schema",
        "stack-effect catalog",
        "stack-effect catalog build",
        "stack-effect catalog workspace",
        "stack-effect catalog workspace reset",
        "stack-effect catalog workspace diff",
        "stack-effect catalog workspace validate",
        "stack-effect skill",
        "stack-effect skill read",
        "stack-effect skill write",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("validates the collected command metadata", () =>
    Effect.gen(function* () {
      const reference = yield* collectCliReference(
        stackEffectCommand,
        pkg.version,
      );

      expect(validateCliReference(reference)).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("renders command pages from the collected metadata", () =>
    Effect.gen(function* () {
      const reference = yield* collectCliReference(
        stackEffectCommand,
        pkg.version,
      );

      const pages = renderCliReferencePages(reference);
      expect(pages.map((page) => page.slug)).toEqual([
        "index",
        "init",
        "create",
        "add",
        "graph",
        "plan",
        "schema",
        "catalog",
        "skill",
      ]);
      expect(pages.find((page) => page.slug === "add")?.content).toContain(
        "# stack-effect add",
      );
      expect(pages.find((page) => page.slug === "add")?.content).not.toContain(
        "## Global options",
      );
      expect(pages.find((page) => page.slug === "index")?.content).toContain(
        "## Global options",
      );
      expect(pages.find((page) => page.slug === "index")?.content).toContain(
        "/catalog-registry",
      );
      expect(pages.find((page) => page.slug === "catalog")?.content).toContain(
        "## stack-effect catalog workspace validate",
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

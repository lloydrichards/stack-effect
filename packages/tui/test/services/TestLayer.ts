import { FileSystem, Layer, Path } from "effect";
import { TestTerminal } from "effect/testing";

export const TestLayer = Layer.mergeAll(
  FileSystem.layerNoop({}),
  Path.layer,
  TestTerminal.layer(),
);

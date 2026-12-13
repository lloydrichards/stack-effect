import { Array as Arr, Record } from "effect";
import { Command } from "foldkit";
import type { Html } from "foldkit/html";

/**
 * Composition helpers for foldkit TEA architecture.
 * Used by the scaffold to compose child features into the root main.ts.
 */

export const Init = {
  child: <Model, Message, ParentMessage, Resources>(
    mod: {
      init: () => readonly [Model, ReadonlyArray<Command.Command<Message, never, Resources>>];
    },
    key: string,
    toParentMessage: (input: { message: Message }) => ParentMessage,
  ) => {
    const [model, cmds] = mod.init();
    const commands = Command.mapMessages(cmds, (message) =>
      toParentMessage({ message }),
    );
    return { key, model, commands };
  },

  compose: <ParentModel, ParentMessage, Resources = never>(
    isModel: (input: unknown) => input is ParentModel,
    ...children: ReadonlyArray<{
      key: string;
      model: unknown;
      commands: ReadonlyArray<Command.Command<ParentMessage, never, Resources>>;
    }>
  ) => {
    const model = Record.fromIterableWith(children, (child) => [
      child.key,
      child.model,
    ]);
    if (!isModel(model))
      throw new Error("Child models do not match the root Model schema");
    const commands = Arr.flatMap(children, (child) => child.commands);
    return { model, commands };
  },
};

export const Views = {
  compose: (...children: ReadonlyArray<Html>): ReadonlyArray<Html> => children,
};

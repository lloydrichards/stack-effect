import { Layer, Match as M, Schema as S } from "effect";
import { FetchHttpClient } from "effect/http";
import { Command, type Runtime, Subscription } from "foldkit";
import type { Document, HtmlBuilder } from "foldkit/html";
import * as Theme from "./features/theme";
import { Init, Views } from "./lib/compose";

// NOTE: Modules append additional runtime resources through Layer.mergeAll.
export const Resources = Layer.mergeAll(FetchHttpClient.layer);
type Resources = Layer.Success<typeof Resources>;

export const Model = S.Struct({
  theme: Theme.Model,
});
export type Model = typeof Model.Type;

export const Message = S.Union([Theme.GotMessage]);
export type Message = typeof Message.Type;

export const update = (model: Model, message: Message) =>
  M.value(message).pipe(
    M.withReturnType<{
      model: Model;
      commands: ReadonlyArray<Command.Command<Message, never, Resources>>;
    }>(),
    M.tagsExhaustive({
      GotThemeMessage: ({ message }) => {
        const [nextChild, cmds] = Theme.update(model.theme, message);
        const mappedCommands = Command.mapMessages(cmds, (message) =>
          Theme.GotMessage({ message }),
        );
        return {
          model: { ...model, theme: nextChild },
          commands: mappedCommands,
        };
      },
    }),
  );

export const init: Runtime.ApplicationInit<Model, Message, void, Resources> = () =>
  Init.compose<Model, Message, Resources>(
    S.is(Model),
    Init.child(Theme, "theme", Theme.GotMessage),
  );

export const subscriptions = Subscription.aggregate<Model, Message, Resources>()();

export const view = (model: Model, h: HtmlBuilder<Message>): Document => {
  return {
    title: "Foldkit Client",
    body: h.div(
      [
        h.Class(
          "relative mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center gap-8 p-4 font-mono",
        ),
      ],
      [
        Theme.view(model.theme, (msg) => Theme.GotMessage({ message: msg }), h),

        h.div(
          [h.Class("text-center")],
          [
            h.h1([h.Class("font-black text-5xl")], ["{{stack:targetName}}"]),
            h.p(
              [h.Class("text-muted-foreground")],
              ["A typesafe fullstack monorepo"],
            ),
          ],
        ),

        h.div(
          [
            h.Class(
              "grid w-full grid-cols-1 gap-6 auto-rows-[minmax(30rem,auto)] lg:auto-rows-[minmax(22rem,auto)] lg:grid-cols-2",
            ),
          ],
          Views.compose(),
        ),
      ],
    ),
  };
};

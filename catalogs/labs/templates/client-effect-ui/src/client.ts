// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI HTML host.
import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";
import { App, Routes } from "./app";
import "./styles.css";

const root = document.getElementById("app");
const state = document.getElementById("state");

if (root && state?.textContent) {
  Schema.decodeEffect(
    Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
  )(state.textContent).pipe(
    Effect.flatMap((hydration) =>
      HtmlHydrate.hydrate(App, Router.props(Routes), root, hydration).pipe(
        Layer.provide([
          BrowserRouter.layer({
            routes: Routes,
            base: import.meta.env.BASE_URL,
          }),
          FetchHttpClient.layer,
        ]),
        Layer.launch,
      ),
    ),
    Effect.tapError(Effect.logError),
    Effect.runFork,
  );
}

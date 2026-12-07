// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI HTML host.
import { Schema } from "effect";
import { Route } from "effect/ui";
import { Html } from "effect/ui/html";

export const Routes = Route.union(
  { Home: Route.make("/") },
  Route.redirect("/index.html", () => ({
    _tag: "Home",
    params: {},
    search: {},
  })),
);

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: Routes }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.main(h.h1("Effect UI")),
});

import { Schema } from "effect";
import { Route } from "effect/ui";
import { Html } from "effect/ui/html";

const routes = { Home: Route.make("/") };

export const Routes: Route.Union<typeof routes> = Route.union(
  routes,
  Route.redirect("/index.html", () => Routes.Home()),
);

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: Routes }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.main(
      h.h1
        .class(
          "m-0 text-[length:clamp(2rem,7vw,3.5rem)] leading-[1.1] tracking-[-0.035em]",
        )
        .children("Effect UI"),
    ),
});

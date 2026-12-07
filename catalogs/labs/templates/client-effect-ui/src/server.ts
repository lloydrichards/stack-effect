// @effect-diagnostics unstableApiUsage:off The Labs scaffold uses the pinned Effect UI server renderer.
import { FetchHttpClient } from "effect/http";
import { Layer } from "effect";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { App, Routes } from "./app";

export const prerender = ["/"];

export default layerHttp(App, {
  routes: Routes,
  document,
  base: import.meta.env.BASE_URL,
}).pipe(Layer.provide(FetchHttpClient.layer));

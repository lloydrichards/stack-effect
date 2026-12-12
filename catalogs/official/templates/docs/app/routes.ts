import { Array as Arr, Option } from "effect";
import { index, route, type RouteConfig } from "@react-router/dev/routes";
import { docsPages } from "./docs-pages";
import { sitePages } from "./site-pages";

export default [
  index(
    Option.getOrUndefined(Arr.findFirst(sitePages, (page) => !page.slug))
      ?.file ?? "routes/home.tsx",
  ),
  ...Arr.map(
    Arr.filter(sitePages, (page) => page.slug !== ""),
    ({ slug, file }) => route(slug, file),
  ),
  route(
    "docs",
    "routes/docs.tsx",
    Arr.map(docsPages, ({ slug, file }) =>
      slug ? route(slug, file) : index(file),
    ),
  ),
] satisfies RouteConfig;

import { addons } from "storybook/manager-api";

addons.setConfig({
  sidebar: { collapsedRoots: ["design", "atoms"] },
});

const storyPathAliases = new Map([
  ["/docs/ui-disclosurepanel--docs", "/docs/molecules-disclosurepanel--docs"],
  [
    "/story/ui-disclosurepanel--default",
    "/story/molecules-disclosurepanel--default",
  ],
  ["/story/ui-disclosurepanel--open", "/story/molecules-disclosurepanel--open"],
  [
    "/story/ui-disclosurepanel--with-metadata",
    "/story/molecules-disclosurepanel--with-metadata",
  ],
  [
    "/story/molecules-disclosurepanel--with-meta-and-actions",
    "/story/molecules-disclosurepanel--with-metadata",
  ],
  ["/story/ui-base-badge--secondary", "/story/ui-base-badge--default"],
  [
    "/story/ui-base-badge--awaiting-confirmation",
    "/story/ui-base-badge--outline",
  ],
  ["/story/ui-base-badge--unavailable", "/story/ui-base-badge--destructive"],
]);

const url = new URL(window.location.href);
const path = url.searchParams.get("path");
// Storybook opens the selected story's group, so start outside the collapsed roots.
const nextPath =
  path === null
    ? "/docs/molecules-codeblock--docs"
    : storyPathAliases.get(path);
if (nextPath !== undefined) {
  url.searchParams.set("path", nextPath);
  window.history.replaceState(window.history.state, "", url);
}

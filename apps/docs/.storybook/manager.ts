import { addons } from "storybook/manager-api";

addons.setConfig({
  sidebar: { collapsedRoots: ["design", "atoms"] },
});

// Storybook opens the selected story's group, so start outside the collapsed roots.
const url = new URL(window.location.href);
if (!url.searchParams.has("path")) {
  url.searchParams.set("path", "/docs/molecules-codeblock--docs");
  window.history.replaceState(window.history.state, "", url);
}

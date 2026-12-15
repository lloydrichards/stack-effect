import { addons } from "storybook/manager-api";

addons.setConfig({
  sidebar: { collapsedRoots: ["design", "atoms"] },
});

const storyPathAliases = new Map([
  [
    "/story/components-organisms-live-example--command-footer",
    "/story/organisms-buildercommand--default",
  ],
  [
    "/story/components-organisms-live-example--shared-recipe",
    "/story/organisms-buildercommand--shared-recipe",
  ],
  [
    "/story/components-organisms-live-example--default",
    "/story/organisms-explorerselection--default",
  ],
  [
    "/story/components-organisms-live-example--shared-preset",
    "/story/organisms-explorerselection--shared-preset",
  ],
  ["/docs/ui-filetree--docs", "/docs/atoms-tree--docs"],
  ["/story/ui-filetree--default", "/story/atoms-tree--default"],
  ["/story/ui-filetree--with-selection", "/story/atoms-tree--default"],
  [
    "/story/ui-filetree--with-status-markers",
    "/story/recipe-builder-repositoryfiletree--with-active-file",
  ],
  [
    "/story/ui-filetree--with-status",
    "/story/recipe-builder-repositoryfiletree--with-active-file",
  ],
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
  [
    "/story/recipe-builder-generatedrepository--split-panes",
    "/story/recipe-builder-generatedrepository--default",
  ],
  [
    "/docs/recipe-builder-repositoryexplorer--docs",
    "/docs/recipe-builder-generatedrepository--docs",
  ],
  [
    "/story/recipe-builder-repositoryexplorer--default",
    "/story/recipe-builder-generatedrepository--default",
  ],
  [
    "/story/recipe-builder-repositoryexplorer--generating",
    "/story/recipe-builder-generatedrepository--loading",
  ],
  [
    "/story/recipe-builder-repositoryexplorer--incomplete-selection",
    "/story/recipe-builder-generatedrepository--incomplete-selection",
  ],
  [
    "/story/recipe-builder-repositoryexplorer--preview-failed",
    "/story/recipe-builder-generatedrepository--error-state",
  ],
  [
    "/story/recipe-builder-targetcard--target-identity",
    "/story/recipe-builder-targetcard--included-automatically",
  ],
  [
    "/story/recipe-builder-targetmoduletree--required-dependencies",
    "/story/recipe-builder-targetmoduletree--default",
  ],
  [
    "/story/recipe-builder-targetoverview--target-provenance",
    "/story/recipe-builder-targetoverview--default",
  ],
]);

// Only redirect retired feature docs. Shared components still use some recipe-builder IDs.
for (const component of [
  "addtargetpicker",
  "builderworkspace",
  "catalogsourcebadge",
  "moduledetails",
  "projectsetup",
  "providerchoices",
  "recipecommand",
  "setupsummary",
  "stackpresetpicker",
  "targetcard",
  "targetmoduletree",
  "targetoverview",
  "targetpanel",
  "targetselectionnotice",
]) {
  storyPathAliases.set(
    `/docs/recipe-builder-${component}--docs`,
    `/story/recipe-builder-${component}--default`,
  );
}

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

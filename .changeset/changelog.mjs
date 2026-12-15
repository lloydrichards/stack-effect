import changelog from "@changesets/cli/changelog";

export default {
  getReleaseLine: changelog.getReleaseLine,
  getDependencyReleaseLine(changesets, dependencies) {
    return changelog.getDependencyReleaseLine(
      changesets,
      dependencies.filter(
        ({ oldVersion, newVersion }) => oldVersion !== newVersion,
      ),
    );
  },
};

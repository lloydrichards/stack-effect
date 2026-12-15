export const registryUrl = (
  appOrigin: string,
  appBasePath: string,
  catalog: "catalog" | "labs" | "author" | "greeting" = "catalog",
) =>
  new URL(
    `registry/v1/${catalog}.json`,
    new URL(
      appBasePath.endsWith("/") ? appBasePath : `${appBasePath}/`,
      appOrigin,
    ),
  ).toString();

/** The official catalog URL on the page's own origin and base path. */
export const officialRegistryUrl = () =>
  registryUrl(globalThis.location.origin, import.meta.env.BASE_URL);

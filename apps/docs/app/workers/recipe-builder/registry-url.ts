import { OFFICIAL_CATALOG_CAPABILITY_QUERY } from "@repo/domain/Catalog";

export const registryUrl = (
  appOrigin: string,
  appBasePath: string,
  catalog: "catalog" | "labs" | "author" = "catalog",
) => {
  const url = new URL(
    `registry/v1/${catalog}.json`,
    new URL(
      appBasePath.endsWith("/") ? appBasePath : `${appBasePath}/`,
      appOrigin,
    ),
  );

  if (catalog === "catalog") url.search = OFFICIAL_CATALOG_CAPABILITY_QUERY;

  return url.href;
};

/** The official catalog URL on the page's own origin and base path. */
export const officialRegistryUrl = () =>
  registryUrl(globalThis.location.origin, import.meta.env.BASE_URL);

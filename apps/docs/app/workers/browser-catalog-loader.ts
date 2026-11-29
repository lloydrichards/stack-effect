import * as BrowserCrypto from "@effect/platform-browser/BrowserCrypto";
import { CatalogLoader } from "@repo/scaffold/Catalog";
import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { IndexedDbCatalogCache } from "./IndexedDbCatalogCache";

export const browserCatalogLoader = CatalogLoader.layer.pipe(
  Layer.provide(IndexedDbCatalogCache),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(BrowserCrypto.layer),
);

// @effect-diagnostics unstableApiUsage:off HttpApiScalar is an unstable Effect 4 API.
import { HttpApiScalar } from "effect/http-api";
import { DocumentedApi } from "./DocumentedApi";

// Serves Effect's bundled Scalar build without Scalar's hosted fonts, so the
// page makes no third-party requests and works without network access.
export const ApiDocsRoutes = HttpApiScalar.layer(DocumentedApi, {
  path: "/docs",
  scalar: { withDefaultFonts: false },
});

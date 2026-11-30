import type { Config } from "@react-router/dev/config";
import { docPages } from "./app/lib/docs-manifest";

export default {
  ssr: false,
  prerender: [
    ...docPages.map((page) => page.route).filter((route) => route !== "/"),
    "/explorer",
  ],
} satisfies Config;

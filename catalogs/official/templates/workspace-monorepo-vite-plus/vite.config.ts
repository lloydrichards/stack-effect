{{stack:#if lint=oxlint}}import lint from "./oxlint.config";
{{stack:/if}}import { defineConfig } from "vite-plus";

export default defineConfig({
  {{stack:#if lint=oxlint}}lint,
  {{stack:/if}}run: {
    cache: {
      scripts: true,
      tasks: true,
    },
  },
});

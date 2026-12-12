{{stack:#if effectOxlint}}import { effectNative, recommended, strict } from "@effect/tsgo/oxlint-presets";
{{stack:/if}}import { defineConfig } from "oxlint";
import rules from "./tools/oxlint.rules";

export default defineConfig({
  extends: [{{stack:#if effectOxlint}}recommended, effectNative, strict, {{stack:/if}}rules],
});

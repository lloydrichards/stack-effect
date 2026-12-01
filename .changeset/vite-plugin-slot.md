---
"stack-effect": patch
---

React and Foldkit clients now declare their Vite plugins in a `plugins` list in `vite.config.ts`, so modules can add a plugin without replacing the file.

Clients created before this change don't have the list. Adding a module that contributes a plugin now stops at Plan with a conflict naming the missing anchor, instead of failing during Apply. To keep your Vite settings, move your plugins into the list before adding the module:

```diff
- import { defineConfig } from "vite";
+ import { defineConfig, type PluginOption } from "vite";
+
+ const plugins = Array.of<PluginOption>(react(), tailwindcss());

  export default defineConfig({
-   plugins: [react(), tailwindcss()],
+   plugins,
```

Plan now checks every `ts-call-arg` and `ts-object-field` anchor in existing files, as it already did for JSX slots.

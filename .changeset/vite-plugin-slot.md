---
"stack-effect": patch
---

React and Foldkit clients now declare their Vite plugins in a `plugins` list in `vite.config.ts`, so modules can add a plugin without replacing the file.

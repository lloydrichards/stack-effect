---
"stack-effect": patch
---

Finalize validates each script's working directory relative to the project and shows it in the prompt and audit output when it differs from the project root. On Windows, it rejects substituted names or paths that require shell quoting. Rename those values or use WSL.

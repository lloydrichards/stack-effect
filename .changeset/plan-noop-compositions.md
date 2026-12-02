---
"stack-effect": patch
---

Plan marks an existing file unchanged when its composed entries are already present or when its only difference is a leading byte order mark. A package manifest with a byte order mark can receive compiled exports or be skipped during Apply. Plan also rejects a file path that would need to be a directory for another planned file.

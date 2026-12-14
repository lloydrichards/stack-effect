---
"stack-effect": minor
"@stack-effect/docs": patch
---

Generated guides and indexes use plain Markdown headings and links. Adding modules preserves existing guide sections, including sections from other target kinds.

When `stack-effect add` encounters an older guide or index with HTML comment markers, it shows the proposed diff. Skip the conflict to keep your edits, or override it to replace the file with the generated Markdown for the current selection. The command previews the final changes before writing.

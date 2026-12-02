---
"stack-effect": patch
---

Catalog caching now carries forward validators from `304` responses. A rotated strong ETag triggers one full fetch so later runs can revalidate against the new ETag.

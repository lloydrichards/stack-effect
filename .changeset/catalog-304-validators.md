---
"stack-effect": patch
---

Catalog revalidation now keeps the validators from a 304 response, so a host that rotates ETags costs one full download per rotation instead of one on every later load. A 304 with a weak ETag or a new `Last-Modified` updates the cached entry. A 304 with a different strong ETag triggers one unconditional download, and the loader keeps that response.

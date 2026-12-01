---
"stack-effect": patch
---

Catalog revalidation now keeps the `ETag` and `Last-Modified` from a 304 response, so a host that rotates ETags no longer makes every later load download the full catalog.

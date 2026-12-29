---
"stack-effect": patch
---

Generated terminal chat and tick streams now wait for slow readers when their queues fill. Managed chat watchers catch up from session history, and receipt screens combine pending storage notifications into one refresh.

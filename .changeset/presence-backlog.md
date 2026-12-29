---
"stack-effect": patch
---

Generated WebSocket presence subscriptions now limit each client’s backlog to 1,000 events. Slow subscribers recover the current roster and statuses after overflow, and immediate disconnects release the client.

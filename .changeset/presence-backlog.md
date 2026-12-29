---
"stack-effect": patch
---

Generated WebSocket presence subscriptions limit each client’s backlog to 1,000 events. Slow subscribers recover the current roster and statuses if either the shared hub or the client queue overflows. Already recovered updates are skipped, and immediate disconnects release the client.

---
"stack-effect": patch
---

Generated SQLite and Postgres apps now report database setup and migration failures through the layer’s typed error channel. Callers can inspect and handle startup errors.

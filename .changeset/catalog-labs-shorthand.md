---
"stack-effect": minor
---

Add `--catalog labs` as shorthand for the Labs catalog. The CLI saves its URL in `stack.effect.json`, and Labs stays a custom source, so its Finalize scripts still need `--trust`. Recipe Builder and `plan` now print `--catalog labs` for the production Labs URL.

```sh
stack-effect create my-app --catalog official --catalog labs
```

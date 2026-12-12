## Register a website

In `alchemy.run.ts`, import the website's `alchemy.ts` by its path relative to the workspace root. For example, a website in `apps/site` can be the only resource in the stack.

```ts
import Website from "./apps/site/alchemy";

const Applications = Effect.gen(function* () {
  const web = yield* Website();
  return { web: web.url };
});
```

If `Applications` already uses `Effect.gen`, add the website there and return `web.url` with the other outputs. If the website has a typed HTTP client, pass its API address to `Website({ VITE_HTTP_API_URL: "https://api.example.com" })`. Open the website URL that `infra:dev` prints.

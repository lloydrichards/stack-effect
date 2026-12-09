# Effect UI client

A Labs client built with the Effect UI HTML host and Vite. Vite renders the page on the server in development and prerenders it to `dist/` for static hosting. The browser hydrates that markup so the Hello API module can send requests.

Edit theme tokens and the Hello panel’s base styles in `src/styles.css`. Tailwind utilities use the same theme tokens.

## Call the Hello API

The HTTP API Client module calls a compatible Hello API. To generate a local server, include `--target server/api:server-http-api` in your recipe. Start that server from `apps/api` with `ALLOWED_ORIGINS=http://localhost:5175` in its environment.

Run `{{stack:runCommand}} dev` from this client directory and open `http://localhost:5175`. Select **Send request** to call `GET /hello`.

To use an existing compatible server, set `VITE_SERVER_URL` before starting Vite or building. The client defaults to `http://localhost:9000`. Allow the client's origin in the API server's CORS configuration.

If the API server sets `HELLO_RATE_LIMIT=1`, send two requests within one minute to see the rate-limit response and its `Retry-After` value.

## Build and preview

Run `{{stack:runCommand}} build`, then `{{stack:runCommand}} preview`. Vite writes a prerendered `dist/index.html` and browser assets. The API server can be offline during the build.

To host under a path such as `/demo/`, set `base: "/demo/"` in `vite.config.ts` before building and previewing.

Keep Vite's default SSR externalization for `effect`. If you later configure `ssr.noExternal` to bundle `effect`, include the component libraries that import `effect/ui` in the same list. The app and those libraries must load the same Effect UI runtime to render their views.

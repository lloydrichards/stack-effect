# Effect UI client

A Labs client built with the Effect UI HTML host and Vite. Vite renders the page on the server in development and prerenders it to `dist/` for static hosting. The browser hydrates that markup so the Hello API module can send requests.

## Call the Hello API

If you selected the HTTP API Client module, start the generated server with `ALLOWED_ORIGINS=http://localhost:5175` in its environment. Run `{{stack:runCommand}} dev` from this client directory and open `http://localhost:5175`. Select **Send request** to call `GET /hello`.

Set `VITE_SERVER_URL` before starting Vite or building if the API runs somewhere other than `http://localhost:9000`. For a deployed client, add the client's origin to the API server's `ALLOWED_ORIGINS`.

If the API server sets `HELLO_RATE_LIMIT=1`, send two requests within one minute to see the rate-limit response and its `Retry-After` value.

## Build and preview

Run `{{stack:runCommand}} build`, then `{{stack:runCommand}} preview`. Vite writes a prerendered `dist/index.html` and browser assets. The API server can be offline during the build.

Keep Vite's default SSR externalization for `effect`. If you later configure `ssr.noExternal` to bundle `effect`, include the component libraries that import `effect/ui` in the same list. The app and those libraries must load the same Effect UI runtime to render their views.

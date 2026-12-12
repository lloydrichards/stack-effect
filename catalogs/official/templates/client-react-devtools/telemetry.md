## Trace a React app with Effect DevTools

In the React app directory, add `VITE_ENABLE_DEVTOOLS=true` to `.env.local`. If the viewer uses a different WebSocket address, set `VITE_DEVTOOLS_URL` in the same file. The default is `ws://localhost:34437`.

Open the Effect DevTools trace viewer. Start or restart the app's Vite development server. Open the app in your browser and trigger an action that creates a span in the Effect atom runtime. Look for that span in the viewer.

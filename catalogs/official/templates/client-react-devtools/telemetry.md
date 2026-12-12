## Trace a React app with Effect DevTools

In the React app directory, add `VITE_ENABLE_DEVTOOLS=true` to `.env.local`. If the viewer uses a different WebSocket address, set `VITE_DEVTOOLS_URL` in the same file. The default is `ws://localhost:34437`.

Create `src/first-trace.tsx` in the React app to send a span when you click a button.

```tsx
import { useAtomSet } from "@effect/atom-react";
import { Effect } from "effect";
import { runtime } from "./lib/atom";

const firstTrace = runtime.fn(() =>
  Effect.void.pipe(Effect.withSpan("react.first-trace")),
);

export function FirstTrace() {
  const sendTrace = useAtomSet(firstTrace);
  return (
    <button type="button" onClick={() => sendTrace()}>
      Send a test span
    </button>
  );
}
```

In `src/app.tsx`, import `{ FirstTrace }` from `"./first-trace"` and render `<FirstTrace />` below `<ThemeToggle />`.

Open the Effect DevTools trace viewer and start or restart the app's Vite development server. Open the app in your browser and click **Send a test span**. Look for the completed `react.first-trace` span in the viewer.

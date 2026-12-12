## Check the CAFE website and API

The CAFE starter registers its Foldkit website and API Worker together in `alchemy.run.ts`. The website receives the Worker URL in `VITE_HTTP_API_URL`.

Run `{{stack:runCommand}} infra:dev` from the workspace root. Open the website URL and select **Call REST API**. The **REST API Response** panel shows the Worker's `Hello Effect!` message.

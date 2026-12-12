## Track a receipt in the browser

From the client directory, run `{{stack:runCommand}} dev` and open the Vite URL. If the API uses an address other than `http://localhost:9000`, set `VITE_SERVER_URL` before starting Vite.

Set `ALLOWED_ORIGINS` in the receipt server environment to the client's origin, including its port. Use the origin from the Vite URL. Separate multiple origins with commas and restart the server.

Enter a fresh **Receipt ID** and select **Start receipt**. The history shows **Pending**, then **Confirmed**. Submit another ID and refresh the page while it is pending. The browser restores the row and resumes polling. Submitting the same ID keeps one row. If the browser stops polling after 30 seconds, refresh to check again.

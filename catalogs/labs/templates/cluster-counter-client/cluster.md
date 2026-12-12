## Increment a counter in the browser

Start the counter API with the client origin in `ALLOWED_ORIGINS`. For example, to allow the default React and Foldkit development origins, run this from the server directory.

```sh
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5174 {{stack:runCommand}} dev
```

From the directory of the client with **Cluster Counter Form**, run `{{stack:runCommand}} dev` and open the URL it prints. If the API uses another address, set `VITE_SERVER_URL` before starting the client.

Enter a **Counter ID** and select **Increment counter** twice. **Counter history** shows the latest count this browser received for each ID. Reload the page to see the saved history. Increment the ID again to get the current count from the server.
